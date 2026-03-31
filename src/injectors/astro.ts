/**
 * Astro injector
 * Astro uses Vite under the hood — server.https config is identical to Vite.
 * Reuses injectIntoSource from the Vite injector.
 */
import { readFile, writeFile } from 'fs/promises';
import { backupFile } from '../utils/backup';
import { parseSource, findTopLevelConfigObject, hasNestedProperty } from './astHelper';
import { injectIntoSource, INJECTION_MARKER } from './vite';

const CERT_DIR = '.trustlocal';

function buildNewConfigFile(): string {
  return `${INJECTION_MARKER}
import { defineConfig } from 'astro/config';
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

export async function injectAstro(configPath: string): Promise<InjectResult> {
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
    if (configObj && hasNestedProperty(configObj, ['server', 'https'])) {
      return { alreadyConfigured: true, created: false };
    }
  } catch { /* proceed */ }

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
