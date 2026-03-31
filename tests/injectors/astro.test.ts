import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { injectAstro } from '../../src/injectors/astro';
import { INJECTION_MARKER } from '../../src/injectors/vite';

async function createTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'trustlocal-astro-test-'));
}

describe('Astro injector — injectAstro', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempDir();
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('returns alreadyConfigured=true when INJECTION_MARKER is already present', async () => {
    const configPath = join(tmpDir, 'astro.config.mjs');
    await writeFile(configPath, `${INJECTION_MARKER}\nimport { defineConfig } from 'astro/config';\nexport default defineConfig({});\n`);

    const result = await injectAstro(configPath);
    expect(result.alreadyConfigured).toBe(true);
    expect(result.created).toBe(false);
  });

  it('returns alreadyConfigured=true when server.https is already in AST', async () => {
    const configPath = join(tmpDir, 'astro.config.mjs');
    await writeFile(configPath, `import { defineConfig } from 'astro/config';
import fs from 'node:fs';
export default defineConfig({
  server: {
    https: {
      key: fs.readFileSync('.trustlocal/localhost-key.pem'),
      cert: fs.readFileSync('.trustlocal/localhost.pem'),
    },
  },
});
`);

    const result = await injectAstro(configPath);
    expect(result.alreadyConfigured).toBe(true);
  });

  it('injects server.https block into an existing Astro config', async () => {
    const configPath = join(tmpDir, 'astro.config.mjs');
    await writeFile(configPath, `import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [],
});
`);

    const result = await injectAstro(configPath);
    expect(result.alreadyConfigured).toBe(false);
    expect(result.created).toBe(false);

    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain(INJECTION_MARKER);
    expect(content).toContain('server');
    expect(content).toContain('https');
    expect(content).toContain('.trustlocal/localhost-key.pem');
    expect(content).toContain('.trustlocal/localhost.pem');
  });

  it('creates a new file when the config file does not exist', async () => {
    const configPath = join(tmpDir, 'astro.config.mjs');

    const result = await injectAstro(configPath);
    expect(result.alreadyConfigured).toBe(false);
    expect(result.created).toBe(true);

    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain(INJECTION_MARKER);
    expect(content).toContain("from 'astro/config'");
    expect(content).toContain('server');
    expect(content).toContain('https');
  });

  it('preserves existing config content after injection', async () => {
    const configPath = join(tmpDir, 'astro.config.mjs');
    await writeFile(configPath, `import { defineConfig } from 'astro/config';
export default defineConfig({
  site: 'https://example.com',
  integrations: [],
});
`);

    await injectAstro(configPath);
    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain("'https://example.com'");
    expect(content).toContain('integrations');
  });
});
