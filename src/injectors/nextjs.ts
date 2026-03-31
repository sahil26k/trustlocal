/**
 * Next.js injector
 *
 * Next.js 15+ removed `experimental.https` from next.config.
 * The correct approach is to patch the `dev` script in package.json
 * to use `--experimental-https` with explicit cert paths, and set
 * NODE_EXTRA_CA_CERTS so Node trusts the local CA.
 *
 * For Next.js < 15 (detected by next version in package.json),
 * we fall back to injecting `experimental.https` into next.config.
 */

import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { backupFile } from '../utils/backup';

export const INJECTION_MARKER = '// trustlocal:https';
export const PKG_INJECTION_MARKER = 'trustlocal:https';

const CERT_DIR = '.trustlocal';

export interface InjectResult {
  alreadyConfigured: boolean;
  created: boolean;
  method: 'package-json-flag' | 'experimental-config' | 'already-done';
}

/**
 * Detect the major version of Next.js installed in the project.
 * Returns the major version number, or null if it can't be determined.
 */
async function detectNextVersion(projectRoot: string): Promise<number | null> {
  try {
    const pkgPath = join(projectRoot, 'node_modules', 'next', 'package.json');
    const content = await readFile(pkgPath, 'utf-8');
    const pkg = JSON.parse(content) as { version?: string };
    const major = parseInt(pkg.version?.split('.')[0] ?? '', 10);
    return isNaN(major) ? null : major;
  } catch {
    return null;
  }
}

/**
 * Inject HTTPS into package.json dev script (Next.js 15+ approach).
 * Adds --experimental-https --experimental-https-key and --experimental-https-cert flags.
 */
export async function injectPackageJsonScript(pkgPath: string): Promise<InjectResult> {
  let content: string;
  try {
    content = await readFile(pkgPath, 'utf-8');
  } catch {
    return { alreadyConfigured: false, created: false, method: 'already-done' };
  }

  if (content.includes(PKG_INJECTION_MARKER)) {
    return { alreadyConfigured: true, created: false, method: 'already-done' };
  }

  const pkg = JSON.parse(content) as {
    scripts?: Record<string, string>;
  };

  if (!pkg.scripts) {
    pkg.scripts = {};
  }

  const devScript = pkg.scripts['dev'] ?? 'next dev';

  // Already has the flag
  if (devScript.includes('--experimental-https')) {
    return { alreadyConfigured: true, created: false, method: 'already-done' };
  }

  // Append HTTPS flags to the dev script
  const certKey = `${CERT_DIR}/localhost-key.pem`;
  const certPem = `${CERT_DIR}/localhost.pem`;
  pkg.scripts['dev'] =
    `${devScript} --experimental-https --experimental-https-key ${certKey} --experimental-https-cert ${certPem}`;

  await backupFile(pkgPath);
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');

  return { alreadyConfigured: false, created: false, method: 'package-json-flag' };
}

/**
 * Inject HTTPS config into a Next.js config file (Next.js < 15 approach).
 * Uses the experimental.https block.
 */
export async function injectNextjsConfig(configPath: string): Promise<InjectResult> {
  let content: string;

  try {
    content = await readFile(configPath, 'utf-8');
  } catch {
    await writeFile(configPath, buildNewConfigFile(), 'utf-8');
    return { alreadyConfigured: false, created: true, method: 'experimental-config' };
  }

  if (content.includes(INJECTION_MARKER)) {
    return { alreadyConfigured: true, created: false, method: 'already-done' };
  }

  if (/experimental\s*:\s*\{[^}]*https\s*:/.test(content)) {
    return { alreadyConfigured: true, created: false, method: 'already-done' };
  }

  await backupFile(configPath);
  const injected = injectIntoSource(content);
  if (!injected) {
    throw new Error(
      `trustlocal could not locate the config object in ${configPath}.\n` +
        'Please add the experimental.https block manually.'
    );
  }

  await writeFile(configPath, injected, 'utf-8');
  return { alreadyConfigured: false, created: false, method: 'experimental-config' };
}

/**
 * Main entry point. Detects Next.js version and uses the right strategy:
 * - Next.js 15+: patch package.json dev script with --experimental-https flags
 * - Next.js < 15: inject experimental.https into next.config.js/ts
 */
export async function injectNextjs(
  configPath: string,
  projectRoot?: string
): Promise<InjectResult> {
  const root = projectRoot ?? join(configPath, '..');
  const nextMajor = await detectNextVersion(root);

  // Next.js 15+ — use CLI flag approach
  if (nextMajor === null || nextMajor >= 15) {
    const pkgPath = join(root, 'package.json');
    return injectPackageJsonScript(pkgPath);
  }

  // Next.js < 15 — use experimental.https config
  return injectNextjsConfig(configPath);
}

// ── Legacy helpers kept for the < 15 path ────────────────────────────────────

function buildNewConfigFile(): string {
  return `${INJECTION_MARKER}
/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    https: {
      key: '${CERT_DIR}/localhost-key.pem',
      cert: '${CERT_DIR}/localhost.pem',
    },
  },
};

module.exports = nextConfig;
`;
}

export function injectIntoSource(source: string): string | null {
  // Simple regex-based injection for the < 15 path
  // Find the opening brace of the config object and insert after it
  const configObjMatch = /(?:const|let|var)\s+\w+\s*(?::\s*\w+\s*)?\s*=\s*\{/.exec(source);
  if (!configObjMatch) return null;

  const insertPos = (configObjMatch.index ?? 0) + configObjMatch[0].length;
  const indent = detectIndentFromSource(source, insertPos);
  const block = buildHttpsBlock(indent);

  return source.slice(0, insertPos) + block + source.slice(insertPos);
}

function buildHttpsBlock(indent: string): string {
  return `
${indent}${INJECTION_MARKER}
${indent}experimental: {
${indent}  https: {
${indent}    key: '${CERT_DIR}/localhost-key.pem',
${indent}    cert: '${CERT_DIR}/localhost.pem',
${indent}  },
${indent}},`;
}

function detectIndentFromSource(source: string, afterPos: number): string {
  const afterBrace = source.slice(afterPos);
  const nextLineMatch = /\n(\s+)/.exec(afterBrace);
  return nextLineMatch?.[1] ?? '  ';
}
