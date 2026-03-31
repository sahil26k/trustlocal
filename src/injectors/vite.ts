/**
 * Vite injector
 *
 * Adds `server.https` to vite.config.js / vite.config.ts using AST-based
 * insertion. Uses fs.readFileSync in the injected code since Vite's
 * server.https accepts https.ServerOptions (requires Buffer/string content,
 * not file paths).
 */

import { readFile, writeFile } from 'fs/promises';
import { backupFile } from '../utils/backup';
import { parseSource, findTopLevelConfigObject, hasNestedProperty, getObjectOpenBraceEnd } from './astHelper';

export const INJECTION_MARKER = '// trustlocal:https';

const CERT_DIR = '.trustlocal';

function buildHttpsBlock(indent: string): string {
  return `
${indent}${INJECTION_MARKER}
${indent}server: {
${indent}  https: {
${indent}    key: fs.readFileSync('${CERT_DIR}/localhost-key.pem'),
${indent}    cert: fs.readFileSync('${CERT_DIR}/localhost.pem'),
${indent}  },
${indent}},`;
}

function buildFsImport(source: string): string {
  // Return the import/require to prepend if fs is not already imported
  if (/import\s+.*\bfs\b.*from\s+['"](?:node:)?fs['"]/.test(source)) return '';
  if (/(?:const|var|let)\s+fs\s*=\s*require\(/.test(source)) return '';
  // Detect module style
  if (/^import\s/m.test(source)) {
    return "import fs from 'node:fs';\n";
  }
  return "const fs = require('fs');\n";
}

function buildNewConfigFile(): string {
  return `${INJECTION_MARKER}
import { defineConfig } from 'vite';
import fs from 'node:fs';

export default defineConfig({
  server: {
    https: {
      key: fs.readFileSync('${CERT_DIR}/localhost-key.pem'),
      cert: fs.readFileSync('${CERT_DIR}/localhost.pem'),
    },
  },
});
`;
}

export interface InjectResult {
  alreadyConfigured: boolean;
  created: boolean;
}

/**
 * Inject HTTPS config into a Vite config file.
 * Creates the file if it doesn't exist.
 * Idempotent — safe to call multiple times.
 */
export async function injectVite(configPath: string): Promise<InjectResult> {
  let content: string;

  try {
    content = await readFile(configPath, 'utf-8');
  } catch {
    await writeFile(configPath, buildNewConfigFile(), 'utf-8');
    return { alreadyConfigured: false, created: true };
  }

  // Idempotency check
  if (content.includes(INJECTION_MARKER)) {
    return { alreadyConfigured: true, created: false };
  }

  try {
    const ast = parseSource(content);
    const configObj = findTopLevelConfigObject(ast);
    if (configObj && hasNestedProperty(configObj, ['server', 'https'])) {
      return { alreadyConfigured: true, created: false };
    }
  } catch {
    // Parse error — proceed
  }

  await backupFile(configPath);

  const injected = injectIntoSource(content);
  if (!injected) {
    throw new Error(
      `trustlocal could not locate the config object in ${configPath}.\n` +
        'Please add the server.https block manually.'
    );
  }

  await writeFile(configPath, injected, 'utf-8');
  return { alreadyConfigured: false, created: false };
}

/**
 * Pure function: insert the HTTPS block into Vite config source.
 */
export function injectIntoSource(source: string): string | null {
  let ast;
  try {
    ast = parseSource(source);
  } catch {
    return null;
  }

  const configObj = findTopLevelConfigObject(ast);
  if (!configObj) return null;

  const insertPos = getObjectOpenBraceEnd(configObj, source);
  if (insertPos < 0) return null;

  const indent = detectIndent(source, configObj);
  const block = buildHttpsBlock(indent);

  // Prepend fs import if needed
  const fsImport = buildFsImport(source);
  const modified = source.slice(0, insertPos) + block + source.slice(insertPos);
  return fsImport ? fsImport + modified : modified;
}

function detectIndent(source: string, configObj: { start?: number | null }): string {
  if (configObj.start === null || configObj.start === undefined) return '  ';
  const bracePos = source.indexOf('{', configObj.start);
  const afterBrace = source.slice(bracePos + 1);
  const nextLineMatch = /\n(\s+)/.exec(afterBrace);
  return nextLineMatch?.[1] ?? '  ';
}
