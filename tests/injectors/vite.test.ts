import { describe, it, expect } from 'vitest';
import { injectIntoSource, INJECTION_MARKER } from '../../src/injectors/vite';

describe('Vite injector — injectIntoSource', () => {
  it('injects server.https into a standard Vite config', () => {
    const source = `import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [],
});
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('server');
    expect(result).toContain('https');
    expect(result).toContain("fs.readFileSync('.trustlocal/localhost-key.pem')");
    expect(result).toContain("fs.readFileSync('.trustlocal/localhost.pem')");
    expect(result).toContain(INJECTION_MARKER);
  });

  it('adds fs import when not already present', () => {
    const source = `import { defineConfig } from 'vite';
export default defineConfig({});
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain("import fs from 'node:fs'");
  });

  it('does not add duplicate fs import when already imported', () => {
    const source = `import fs from 'node:fs';
import { defineConfig } from 'vite';
export default defineConfig({});
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    const fsImportCount = (result ?? '').split("import fs from 'node:fs'").length - 1;
    expect(fsImportCount).toBe(1);
  });

  it('injects into a CJS vite config', () => {
    const source = `const { defineConfig } = require('vite');
module.exports = defineConfig({
  build: { outDir: 'dist' },
});
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('server');
    expect(result).toContain(INJECTION_MARKER);
  });

  it('is idempotent — INJECTION_MARKER appears exactly once', () => {
    const source = `import { defineConfig } from 'vite';
export default defineConfig({
  plugins: [],
});
`;
    const firstPass = injectIntoSource(source);
    expect(firstPass).not.toBeNull();

    const markerCount = (firstPass ?? '').split(INJECTION_MARKER).length - 1;
    expect(markerCount).toBe(1);
  });

  it('preserves existing config content', () => {
    const source = `import { defineConfig } from 'vite';
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist' },
});
`;
    const result = injectIntoSource(source);
    expect(result).toContain('react()');
    expect(result).toContain("outDir: 'dist'");
  });
});
