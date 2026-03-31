/**
 * trustlocal.json reader / writer
 *
 * This file is committed to the project repo. It contains NO secrets —
 * only metadata needed for teammates to reproduce the setup.
 */

import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import type { Framework } from '../detector/framework';

export const CONFIG_FILENAME = 'trustlocal.json';
export const CERT_DIR = '.trustlocal';

export interface TrustlocalConfig {
  /** Config file format version — not the npm package version. Currently always "1". */
  schemaVersion: '1';
  framework: Framework;
  domains: string[];
  /** Relative path from project root to the cert directory */
  certDir: string;
  /** Config files that were injected (relative paths) */
  configFiles: string[];
  createdAt: string;
}

/**
 * Read and parse trustlocal.json from the project root.
 * Returns null if the file does not exist.
 * Throws if the file exists but is malformed.
 */
export async function readConfig(cwd: string): Promise<TrustlocalConfig | null> {
  const configPath = join(cwd, CONFIG_FILENAME);
  try {
    const raw = await readFile(configPath, 'utf-8');
    return JSON.parse(raw) as TrustlocalConfig;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error(`Failed to parse ${CONFIG_FILENAME}: ${String(err)}`);
  }
}

/**
 * Write trustlocal.json to the project root.
 */
export async function writeConfig(cwd: string, config: TrustlocalConfig): Promise<void> {
  const configPath = join(cwd, CONFIG_FILENAME);
  await writeFile(configPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

/**
 * Build a new TrustlocalConfig from the given parameters.
 */
export function buildConfig(params: {
  framework: Framework;
  domains: string[];
  certDir?: string;
  configFiles: string[];
}): TrustlocalConfig {
  return {
    schemaVersion: '1',
    framework: params.framework,
    domains: params.domains,
    certDir: params.certDir ?? CERT_DIR,
    configFiles: params.configFiles,
    createdAt: new Date().toISOString(),
  };
}
