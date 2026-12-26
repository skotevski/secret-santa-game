import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * A self-signed certificate for this laptop's address, made once with the system's `openssl` and kept in the
 * data dir. Browsers warn about it, but only a secure page may read phone motion, so it's how to test that.
 */
export function localCertificate(dataDir: string, address: string): { key: Buffer; cert: Buffer } {
  mkdirSync(dataDir, { recursive: true });
  const key = path.join(dataDir, `${address}.key`);
  const cert = path.join(dataDir, `${address}.crt`);
  if (!existsSync(key) || !existsSync(cert)) {
    // Phones refuse certificates that last longer than 825 days or don't list the address.
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '365',
      '-keyout', key, '-out', cert, '-subj', `/CN=${address}`,
      '-addext', `subjectAltName=IP:${address},IP:127.0.0.1,DNS:localhost`,
      '-addext', 'extendedKeyUsage=serverAuth',
    ], { stdio: 'pipe' });
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}
