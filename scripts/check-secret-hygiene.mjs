// Fails when a tracked file looks like a credential: a key or certificate file, a private key block, a provider token, or a connection string with a
// real password. Only files tracked at HEAD are read (git ls-files), so the retired program's history, which cannot be changed from here, does not
// fail every build; secret scanning and push protection on the host catch what a pattern list cannot.
// Run: npm run check:secret-hygiene
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';

const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((path) => !path.endsWith('package-lock.json') && !path.endsWith('packages.lock.json'));

const binaryExtensions = new Set(['.ico', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff', '.woff2', '.pdf', '.dll', '.exe', '.zip']);

// The example environment file lists names with deliberately unusable values.
const allowedNames = new Set(['.env.example']);
const forbiddenName = /(?:^|\/)(?:\.env(?:\..+)?|id_rsa|id_ed25519|.*\.(?:pfx|p12|pem|key|snk|jks|keystore))$/i;

const forbiddenContent = [
  [/-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/, 'a private key block'],
  [/\bghp_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/, 'a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key id'],
  [/\bxox[baprs]-[A-Za-z0-9-]{20,}/, 'a Slack token'],
  [/\bAccountKey=[A-Za-z0-9+/=]{40,}/, 'a storage account key'],
  // A connection string whose password is a literal. Placeholders (<...>, $VAR, ${VAR}, %VAR%, REPLACE-ME, an empty value) are fine.
  [/\b(?:Password|Pwd)=(?![<$%{\s;'"`]|REPLACE-ME)[^;\s'"`]{4,}/i, 'a connection string with a literal password'],
];

const failures = [];
for (const path of tracked) {
  if (!existsSync(path)) continue;
  if (allowedNames.has(path)) continue;
  if (forbiddenName.test(path)) {
    failures.push(`${path}: a key, certificate or environment file must not be tracked`);
    continue;
  }
  if (binaryExtensions.has(extname(path).toLowerCase())) continue;
  const content = readFileSync(path, 'utf8');
  for (const [pattern, label] of forbiddenContent) {
    if (pattern.test(content)) failures.push(`${path}: looks like ${label}`);
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}

console.log(`Checked ${tracked.length} tracked files: no key files, private keys, provider tokens or literal passwords.`);
