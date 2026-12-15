#!/usr/bin/env bash
# Proves a backup can be restored: restores it into a temporary database next to the real one, compares what it contains with the
# source database, then drops the temporary database. Never restores over a live database.
#
# Usage: scripts/verify-restore.sh [path-to-backup.bak.cms]     (default: the newest backup of CONSTRUCTOPX_DB_NAME in CONSTRUCTOPX_BACKUP_DIR)
# Same environment as scripts/backup-database.sh, plus, for an encrypted backup (the normal kind):
#   CONSTRUCTOPX_BACKUP_KEY    path to the PRIVATE key that matches the backup certificate. It is supplied only for this run and is never kept
#                              on the production server: run this on a separate restore-check machine that has its own SQL Server and a copy
#                              of the backup (docs/operations/backup-and-restore.md). The decrypted copy is deleted when the script ends.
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

if ! [[ "$DB" =~ ^[A-Za-z0-9_]+$ ]]; then echo "CONSTRUCTOPX_DB_NAME may contain only letters, digits and underscores." >&2; exit 2; fi
SQLCMD="$(command -v sqlcmd || echo /opt/mssql-tools18/bin/sqlcmd)"
[ -x "$SQLCMD" ] || { echo "sqlcmd was not found. Install mssql-tools18." >&2; exit 2; }
run_sql() { "$SQLCMD" -S "$SERVER" -U "$LOGIN" "${TRUST[@]}" -b -h -1 -W -s "|" -Q "SET NOCOUNT ON; $1"; }
# Everything put inside a T-SQL string literal is either validated against a short allow-list or has its single quotes doubled.
sql_quote() { printf '%s' "${1//\'/\'\'}"; }

file="${1:-}"
if [ -n "$file" ] && { ! [[ "$file" =~ ^[A-Za-z0-9_./:\\\ -]+$ ]] || [[ "$file" == *..* ]]; }; then
  echo "The backup path may contain only letters, digits and _ . / : \\ - and spaces, and no '..'." >&2; exit 2
fi
if [ -z "$file" ]; then
  newest="$(ls -1t "$LOCAL_DIR"/"${DB}"_*.bak "$LOCAL_DIR"/"${DB}"_*.bak.cms 2>/dev/null | head -n 1 || true)"
  [ -n "$newest" ] || { echo "No backup of $DB found in $LOCAL_DIR." >&2; exit 1; }
  file="$DIR/$(basename "$newest")"
  local_file="$newest"
else
  local_file="$LOCAL_DIR/$(basename "$file")"
fi

if [ -f "$local_file.sha256" ]; then
  (cd "$(dirname "$local_file")" && sha256sum -c "$(basename "$local_file").sha256") || { echo "The backup no longer matches its SHA-256. Do not use it." >&2; exit 1; }
fi

temp="${DB}_RestoreCheck_$(date -u +%Y%m%d%H%M%S)"

# An encrypted backup is decrypted next to it for the length of this run. SQL Server (a different user inside its container) has to be
# able to read the copy, so it is made readable only while the check runs, and it is deleted when the script ends, whatever the outcome.
decrypted=""
remove_decrypted() { [ -z "$decrypted" ] || rm -f -- "$decrypted"; }
trap remove_decrypted EXIT
if [[ "$local_file" == *.cms ]]; then
  : "${CONSTRUCTOPX_BACKUP_KEY:?This backup is encrypted. Set CONSTRUCTOPX_BACKUP_KEY to the private key that matches the backup certificate.}"
  [ -r "$CONSTRUCTOPX_BACKUP_KEY" ] || { echo "The private key $CONSTRUCTOPX_BACKUP_KEY cannot be read." >&2; exit 2; }
  command -v openssl >/dev/null || { echo "openssl was not found; it is needed to decrypt the backup." >&2; exit 2; }
  decrypted="$LOCAL_DIR/${DB}_RestoreCheck_$$.bak"
  echo "Decrypting $(basename "$local_file") for the check"
  openssl cms -decrypt -binary -inform DER -in "$local_file" -out "$decrypted" -inkey "$CONSTRUCTOPX_BACKUP_KEY" ||
    { echo "The backup could not be decrypted with that key." >&2; exit 1; }
  chmod 644 "$decrypted"
  file="$DIR/$(basename "$decrypted")"
fi
data_dir="$(run_sql "SELECT CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS nvarchar(260));" | head -n 1)"
quoted_file="$(sql_quote "$file")"
echo "Restoring $(basename "$file") into temporary database [$temp]"

moves=""
while IFS='|' read -r logical _ physical_type _; do
  [ -z "$logical" ] && continue
  ext="mdf"; [ "$physical_type" = "L" ] && ext="ldf"
  # The logical name comes from inside the backup file, which is not trusted: quote it for T-SQL, and keep only safe characters in
  # the physical file name so it can never point outside the data folder.
  safe_name="${logical//[^A-Za-z0-9_]/_}"
  moves="$moves, MOVE N'$(sql_quote "$logical")' TO N'$(sql_quote "${data_dir}${temp}_${safe_name}.${ext}")'"
done < <(run_sql "RESTORE FILELISTONLY FROM DISK = N'${quoted_file}';")

cleanup() { remove_decrypted; run_sql "IF DB_ID(N'$temp') IS NOT NULL BEGIN ALTER DATABASE [$temp] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$temp]; END" >/dev/null 2>&1 || true; }
trap cleanup EXIT

run_sql "RESTORE DATABASE [$temp] FROM DISK = N'${quoted_file}' WITH CHECKSUM${moves};" >/dev/null

count() { run_sql "SELECT COUNT(*) FROM [$1].sys.tables;" | head -n 1; }
migrations() { run_sql "IF OBJECT_ID(N'[$1].dbo.__EFMigrationsHistory') IS NOT NULL EXEC(N'SELECT COUNT(*) FROM [$1].dbo.__EFMigrationsHistory') ELSE SELECT 0;" | head -n 1; }

restored_tables="$(count "$temp")"; restored_migrations="$(migrations "$temp")"
echo "Restored database: $restored_tables tables, $restored_migrations applied migrations."
if [ -n "$(run_sql "SELECT DB_ID(N'$DB');" | head -n 1 | tr -d ' ' | grep -v '^NULL$' || true)" ]; then
  source_tables="$(count "$DB")"; source_migrations="$(migrations "$DB")"
  echo "Source database:   $source_tables tables, $source_migrations applied migrations."
  if [ "$restored_tables" != "$source_tables" ] || [ "$restored_migrations" -gt "$source_migrations" ]; then
    echo "NOTE: the restored copy differs from the live database. That is expected if the schema changed after the backup was taken; check the date." >&2
  fi
fi
echo "OK: the backup restores. Temporary database [$temp] will now be dropped."
