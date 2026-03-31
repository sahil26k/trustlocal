/**
 * Nginx injector
 *
 * Injects ssl_certificate / ssl_certificate_key directives into the
 * server { } block of nginx.conf and adds `listen 443 ssl` if not present.
 * Always backs up the file before mutating.
 * Idempotent — checks for the injection marker before writing.
 */

import { readFile, writeFile } from 'fs/promises';
import { backupFile } from '../utils/backup';

export const INJECTION_MARKER = '# trustlocal:https';

const CERT_DIR = '.trustlocal';

function buildSslBlock(indent: string): string {
  return (
    `\n${indent}${INJECTION_MARKER}\n` +
    `${indent}listen 443 ssl;\n` +
    `${indent}ssl_certificate     ${CERT_DIR}/localhost.pem;\n` +
    `${indent}ssl_certificate_key ${CERT_DIR}/localhost-key.pem;\n`
  );
}

export interface InjectResult {
  alreadyConfigured: boolean;
}

/**
 * Inject SSL directives into nginx.conf.
 * Idempotent — safe to call multiple times.
 */
export async function injectNginx(configPath: string): Promise<InjectResult> {
  const content = await readFile(configPath, 'utf-8');

  // Idempotency check
  if (content.includes(INJECTION_MARKER)) {
    return { alreadyConfigured: true };
  }

  await backupFile(configPath);

  const injected = injectIntoSource(content);
  if (!injected) {
    throw new Error(
      `trustlocal could not locate a server { } block in nginx.conf.\n` +
        'Please add the ssl_certificate directives manually.'
    );
  }

  await writeFile(configPath, injected, 'utf-8');
  return { alreadyConfigured: false };
}

/**
 * Pure function: inject SSL block into nginx.conf source.
 * Finds the first `server {` block and inserts directives after its opening brace.
 */
export function injectIntoSource(source: string): string | null {
  // Match `server {` with optional whitespace
  const serverBlockMatch = /(\bserver\s*\{)/.exec(source);
  if (!serverBlockMatch || serverBlockMatch.index === undefined) return null;

  // Position after the `{`
  const insertPos = serverBlockMatch.index + serverBlockMatch[0].length;

  // Detect indentation by looking at existing directives inside the server block
  const afterBrace = source.slice(insertPos);
  const indentMatch = /\n(\s+)/.exec(afterBrace);
  const indent = indentMatch?.[1] ?? '    ';

  const block = buildSslBlock(indent);
  return source.slice(0, insertPos) + block + source.slice(insertPos);
}
