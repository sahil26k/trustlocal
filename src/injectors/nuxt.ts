/**
 * Nuxt injector
 * Injects devServer.https into nuxt.config.ts using AST-based insertion.
 * Nuxt devServer.https accepts file paths as strings (not Buffer/stream).
 */
import { readFile, writeFile } from 'fs/promises';
import { backupFile } from '../utils/backup';
import { parseSource, findTopLevelConfigObject, hasNestedProperty, getObjectOpenBraceEnd } from './astHelper';

export const INJECTION_MARKER = '// trustlocal:https';
const CERT_DIR = '.trustlocal';

function buildDevServerBlock(indent: string): string {
  return `
${indent}${INJECTION_MARKER}
${indent}devServer: {
${indent}  https: {
${indent}    key: '${CERT_DIR}/localhost-key.pem',
${indent}    cert: '${CERT_DIR}/localhost.pem',
${indent}  },
${indent}},`;
}

function buildNewConfigFile(): string {
  return `${INJECTION_MARKER}
// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  devServer: {
    https: {
      key: '${CERT_DIR}/localhost-key.pem',
      cert: '${CERT_DIR}/localhost.pem',
    },
  },
});
`;
}

export interface InjectResult {
  alreadyConfigured: boolean;
  created: boolean;
}

function detectIndent(source: string, configObj: { start?: number | null }): string {
  if (configObj.start === null || configObj.start === undefined) return '  ';
  const bracePos = source.indexOf('{', configObj.start);
  const afterBrace = source.slice(bracePos + 1);
  const nextLineMatch = /\n(\s+)/.exec(afterBrace);
  return nextLineMatch?.[1] ?? '  ';
}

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
  const block = buildDevServerBlock(indent);

  return source.slice(0, insertPos) + block + source.slice(insertPos);
}

export async function injectNuxt(configPath: string): Promise<InjectResult> {
  let content: string;
  try {
    content = await readFile(configPath, 'utf-8');
  } catch {
    await writeFile(configPath, buildNewConfigFile(), 'utf-8');
    return { alreadyConfigured: false, created: true };
  }

  if (content.includes(INJECTION_MARKER)) {
    return { alreadyConfigured: true, created: false };
  }

  try {
    const ast = parseSource(content);
    const configObj = findTopLevelConfigObject(ast);
    if (configObj && hasNestedProperty(configObj, ['devServer', 'https'])) {
      return { alreadyConfigured: true, created: false };
    }
  } catch { /* proceed */ }

  await backupFile(configPath);
  const injected = injectIntoSource(content);
  if (!injected) {
    throw new Error(
      `trustlocal could not locate the config object in ${configPath}.\n` +
      'Please add the devServer.https block manually.'
    );
  }
  await writeFile(configPath, injected, 'utf-8');
  return { alreadyConfigured: false, created: false };
}
