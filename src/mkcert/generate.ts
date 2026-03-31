import { execSync } from 'child_process';
import { mkdir } from 'fs/promises';
import { join } from 'path';

export interface GenerateResult {
  certFile: string;
  keyFile: string;
  domains: string[];
}

export const CERT_FILENAME = 'localhost.pem';
export const KEY_FILENAME = 'localhost-key.pem';

/**
 * Generate trusted certificates for the given domains using mkcert.
 * Cert files are written into certDir (relative to cwd).
 * Returns paths relative to cwd.
 */
export async function generateCerts(
  certDir: string,
  domains: string[],
  cwd: string
): Promise<GenerateResult> {
  const absoluteCertDir = join(cwd, certDir);

  await mkdir(absoluteCertDir, { recursive: true });

  const certFile = join(certDir, CERT_FILENAME);
  const keyFile = join(certDir, KEY_FILENAME);
  const absoluteCertFile = join(cwd, certFile);
  const absoluteKeyFile = join(cwd, keyFile);

  // Shell out — never reimplement cert generation in JS
  const domainArgs = domains.map((d) => `"${d}"`).join(' ');
  const command =
    `mkcert -cert-file "${absoluteCertFile}" -key-file "${absoluteKeyFile}" ${domainArgs}`;

  try {
    execSync(command, { stdio: 'inherit', cwd });
  } catch (err) {
    const output = err instanceof Error ? err.message : String(err);
    throw new Error(`Certificate generation failed:\n${output}`);
  }

  return { certFile, keyFile, domains };
}

/**
 * Install the local CA into the system/browser trust stores.
 * May prompt for sudo on macOS/Linux.
 */
export function installCA(): void {
  execSync('mkcert -install', { stdio: 'inherit' });
}

/**
 * Get the cert expiry date by shelling out to openssl.
 * Falls back to "now + 2 years" if openssl is unavailable.
 */
export function getCertExpiry(certPath: string): Date {
  try {
    const output = execSync(`openssl x509 -enddate -noout -in "${certPath}"`, {
      encoding: 'utf-8',
      stdio: 'pipe',
    }).trim();
    // e.g. "notAfter=Jan 10 00:00:00 2028 GMT"
    const match = /notAfter=(.+)/.exec(output);
    if (!match?.[1]) throw new Error('Unexpected openssl output');
    return new Date(match[1]);
  } catch {
    const date = new Date();
    date.setFullYear(date.getFullYear() + 2);
    return date;
  }
}

/** Delete old cert files so they can be regenerated. */
export async function deleteCerts(certDir: string, cwd: string): Promise<void> {
  const { unlink } = await import('fs/promises');
  for (const filename of [CERT_FILENAME, KEY_FILENAME]) {
    try {
      await unlink(join(cwd, certDir, filename));
    } catch {
      // File may not exist — that's fine
    }
  }
}
