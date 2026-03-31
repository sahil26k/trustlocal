import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { injectNuxt, injectIntoSource, INJECTION_MARKER } from '../../src/injectors/nuxt';

async function createTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'trustlocal-nuxt-test-'));
}

describe('Nuxt injector — injectIntoSource', () => {
  it('injects devServer.https block into a standard Nuxt config', () => {
    const source = `// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  devtools: { enabled: true },
});
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain(INJECTION_MARKER);
    expect(result).toContain('devServer');
    expect(result).toContain('https');
    // Nuxt uses string paths, NOT fs.readFileSync
    expect(result).toContain("'.trustlocal/localhost-key.pem'");
    expect(result).toContain("'.trustlocal/localhost.pem'");
    expect(result).not.toContain('fs.readFileSync');
  });

  it('returns null for unparseable source', () => {
    const result = injectIntoSource('this is not valid js {{ garbage');
    expect(result).toBeNull();
  });

  it('preserves existing config content', () => {
    const source = `export default defineNuxtConfig({
  devtools: { enabled: true },
  modules: ['@nuxtjs/tailwindcss'],
});
`;
    const result = injectIntoSource(source);
    expect(result).toContain('devtools');
    expect(result).toContain('@nuxtjs/tailwindcss');
  });
});

describe('Nuxt injector — injectNuxt', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempDir();
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('returns alreadyConfigured=true when INJECTION_MARKER is already present', async () => {
    const configPath = join(tmpDir, 'nuxt.config.ts');
    await writeFile(configPath, `${INJECTION_MARKER}\nexport default defineNuxtConfig({});\n`);

    const result = await injectNuxt(configPath);
    expect(result.alreadyConfigured).toBe(true);
    expect(result.created).toBe(false);
  });

  it('returns alreadyConfigured=true when devServer.https is already in AST', async () => {
    const configPath = join(tmpDir, 'nuxt.config.ts');
    await writeFile(configPath, `export default defineNuxtConfig({
  devServer: {
    https: {
      key: '.trustlocal/localhost-key.pem',
      cert: '.trustlocal/localhost.pem',
    },
  },
});
`);

    const result = await injectNuxt(configPath);
    expect(result.alreadyConfigured).toBe(true);
  });

  it('injects devServer.https with string paths (not fs.readFileSync)', async () => {
    const configPath = join(tmpDir, 'nuxt.config.ts');
    await writeFile(configPath, `export default defineNuxtConfig({
  devtools: { enabled: true },
});
`);

    const result = await injectNuxt(configPath);
    expect(result.alreadyConfigured).toBe(false);
    expect(result.created).toBe(false);

    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain(INJECTION_MARKER);
    expect(content).toContain('devServer');
    expect(content).toContain('https');
    expect(content).toContain("'.trustlocal/localhost-key.pem'");
    expect(content).toContain("'.trustlocal/localhost.pem'");
    expect(content).not.toContain('fs.readFileSync');
  });

  it('creates a new file when the config file does not exist', async () => {
    const configPath = join(tmpDir, 'nuxt.config.ts');

    const result = await injectNuxt(configPath);
    expect(result.alreadyConfigured).toBe(false);
    expect(result.created).toBe(true);

    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain(INJECTION_MARKER);
    expect(content).toContain('devServer');
    expect(content).toContain('https');
    expect(content).not.toContain('fs.readFileSync');
  });

  it('preserves existing config content after injection', async () => {
    const configPath = join(tmpDir, 'nuxt.config.ts');
    await writeFile(configPath, `export default defineNuxtConfig({
  modules: ['@nuxtjs/tailwindcss'],
  devtools: { enabled: true },
});
`);

    await injectNuxt(configPath);
    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain('@nuxtjs/tailwindcss');
    expect(content).toContain('devtools');
  });
});
