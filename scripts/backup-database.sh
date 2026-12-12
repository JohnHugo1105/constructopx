#!/usr/bin/env bash
# Takes a verified backup of ConstructOPX database.
#
#   * COPY_ONLY, so it never disturbs the differential/log backup chain of any other backup job.
#   * CHECKSUM, so page corruption is detected while writing; then RESTORE VERIFYONLY re-reads the file.
#   * Encrypted with the public certificate in CONSTRUCTOPX_BACKUP_CERT (openssl cms, AES-256-GCM), and the plain .bak is deleted. The
#     server holds only the public certificate, so a stolen backup cannot be read without the private key, which is kept off the server.
#   * A SHA-256 sidecar file of the encrypted file, so a copy of the backup can be proven identical later.
#
# A backup without a checksum is not a recovery point, and a backup that was never restored is not restore evidence:
# run scripts/verify-restore.sh on a schedule too (docs/operations/backup-and-restore.md).
#
# The script refuses to run without CONSTRUCTOPX_BACKUP_CERT. CONSTRUCTOPX_BACKUP_ALLOW_UNENCRYPTED=true keeps the plain .bak and exists
# for a throwaway local test only; never set it on a server that holds real data.
#
# Configuration (environment; the password is never accepted as an argument and never printed):
#   CONSTRUCTOPX_BACKUP_CERT       path to the PUBLIC certificate (PEM) the backup is encrypted to (required; OpenSSL 3 or newer)
#   CONSTRUCTOPX_BACKUP_ALLOW_UNENCRYPTED   true only for a local test (see above)
#   SQLCMDPASSWORD or CONSTRUCTOPX_DB_PASSWORD   the SQL login's password (required)
#   CONSTRUCTOPX_SQL_SERVER        default localhost,1433
#   CONSTRUCTOPX_SQL_USER          default sa (use a dedicated backup login in production)
#   CONSTRUCTOPX_SQL_TRUST_CERT    default true (set false when the server has a certificate the client trusts)
#   CONSTRUCTOPX_DB_NAME           default ConstructOpx
#   CONSTRUCTOPX_BACKUP_DIR        directory as SQL Server sees it, default /var/opt/mssql/backup (compose mounts CONSTRUCTOPX_BACKUP_HOST_DIR there)
#   CONSTRUCTOPX_BACKUP_LOCAL_DIR  the same directory as this script sees it (differs when SQL Server runs in a container
#                         with a mounted volume); default CONSTRUCTOPX_BACKUP_DIR
set -euo pipefail
umask 077

export SQLCMDPASSWORD="${SQLCMDPASSWORD:-${CONSTRUCTOPX_DB_PASSWORD:-}}"
: "${SQLCMDPASSWORD:?Set SQLCMDPASSWORD or CONSTRUCTOPX_DB_PASSWORD}"
SERVER="${CONSTRUCTOPX_SQL_SERVER:-localhost,1433}"
LOGIN="${CONSTRUCTOPX_SQL_USER:-sa}"
DB="${CONSTRUCTOPX_DB_NAME:-ConstructOpx}"
DIR="${CONSTRUCTOPX_BACKUP_DIR:-/var/opt/mssql/backup}"
LOCAL_DIR="${CONSTRUCTOPX_BACKUP_LOCAL_DIR:-$DIR}"
TRUST=()
[ "${CONSTRUCTOPX_SQL_TRUST_CERT:-true}" = "true" ] && TRUST=(-C)
CERT="${CONSTRUCTOPX_BACKUP_CERT:-}"
ALLOW_PLAIN="${CONSTRUCTOPX_BACKUP_ALLOW_UNENCRYPTED:-false}"

if [ -z "$CERT" ] && [ "$ALLOW_PLAIN" != "true" ]; then
  echo "Set CONSTRUCTOPX_BACKUP_CERT to the public certificate the backup is encrypted to (docs/operations/backup-and-restore.md)." >&2
  echo "A backup holds worker personal data and pay, so this script does not write an unencrypted one unless CONSTRUCTOPX_BACKUP_ALLOW_UNENCRYPTED=true (local test only)." >&2
  exit 2
fi
if [ -n "$CERT" ]; then
  [ -r "$CERT" ] || { echo "The backup certificate $CERT cannot be read." >&2; exit 2; }
  command -v openssl >/dev/null || { echo "openssl was not found; it is needed to encrypt the backup." >&2; exit 2; }
fi

if ! [[ "$DB" =~ ^[A-Za-z0-9_]+$ ]]; then echo "CONSTRUCTOPX_DB_NAME may contain only letters, digits and underscores." >&2; exit 2; fi
SQLCMD="$(command -v sqlcmd || echo /opt/mssql-tools18/bin/sqlcmd)"
[ -x "$SQLCMD" ] || { echo "sqlcmd was not found. Install mssql-tools18." >&2; exit 2; }

run_sql() { "$SQLCMD" -S "$SERVER" -U "$LOGIN" "${TRUST[@]}" -b -h -1 -W -Q "$1"; }

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$DIR/${DB}_${stamp}.bak"
local_file="$LOCAL_DIR/${DB}_${stamp}.bak"

echo "Backing up [$DB] to $file"
run_sql "SET NOCOUNT ON; BACKUP DATABASE [$DB] TO DISK = N'$file' WITH COPY_ONLY, CHECKSUM, COMPRESSION, STATS = 25;"

echo "Verifying the backup file (RESTORE VERIFYONLY ... WITH CHECKSUM)"
run_sql "SET NOCOUNT ON; RESTORE VERIFYONLY FROM DISK = N'$file' WITH CHECKSUM;"

if [ ! -r "$local_file" ]; then
  echo "$local_file is not readable from here, so it cannot be encrypted or checksummed. Run this script as a user who can read the backup folder (the SQL Server container writes it as its own user; use sudo), or set CONSTRUCTOPX_BACKUP_LOCAL_DIR." >&2
  exit 1
fi

if [ -n "$CERT" ]; then
  echo "Encrypting the backup to the public certificate (the server holds no key that can decrypt it)"
  encrypted="$local_file.cms"
  if ! openssl cms -encrypt -binary -aes-256-gcm -outform DER -in "$local_file" -out "$encrypted" "$CERT"; then
    rm -f -- "$encrypted"
    echo "Encryption failed; the plain backup was left in place so it is not lost. Fix the problem and run again, then delete $local_file." >&2
    exit 1
  fi
  [ -s "$encrypted" ] || { rm -f -- "$encrypted"; echo "The encrypted backup is empty; the plain backup was left in place." >&2; exit 1; }
  rm -f -- "$local_file"
  [ ! -e "$local_file" ] || { echo "The plain backup $local_file could not be deleted. Delete it now; it is not encrypted." >&2; exit 1; }
  local_file="$encrypted"
else
  echo "WARNING: CONSTRUCTOPX_BACKUP_ALLOW_UNENCRYPTED=true, so $(basename "$local_file") is a plain backup. Local test only." >&2
fi

(cd "$LOCAL_DIR" && sha256sum "$(basename "$local_file")" > "$(basename "$local_file").sha256")
echo "SHA-256 recorded in $(basename "$local_file").sha256"
echo "OK: $(basename "$local_file") is a verified backup. It is a recovery point only once copied off this server and restore-tested."
