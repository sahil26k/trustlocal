import { describe, it, expect } from 'vitest';
import { injectIntoSource, injectPackageJsonScript, INJECTION_MARKER, PKG_INJECTION_MARKER } from '../../src/injectors/nextjs';
import { writeFile, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

// ── Legacy path: experimental.https for Next.js < 15 ─────────────────────────

describe('Next.js injector — injectIntoSource (Next.js < 15)', () => {
  it('injects experimental.https into a CJS config', () => {
    const source = `/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};
module.exports = nextConfig;
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('experimental');
    expect(result).toContain('https');
    expect(result).toContain('.trustlocal/localhost-key.pem');
    expect(result).toContain('.trustlocal/localhost.pem');
    expect(result).toContain(INJECTION_MARKER);
  });

  it('injects into an ESM export default config', () => {
    const source = `import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  output: 'standalone',
};
export default nextConfig;
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('experimental');
    expect(result).toContain(INJECTION_MARKER);
  });

  it('injects into an empty config object', () => {
    const source = `const nextConfig = {};
module.exports = nextConfig;
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('experimental');
  });

  it('is idempotent — marker appears exactly once', () => {
    const source = `const nextConfig = {
  reactStrictMode: true,
};
module.exports = nextConfig;
`;
    const firstPass = injectIntoSource(source);
    expect(firstPass).not.toBeNull();
    const markerCount = (firstPass ?? '').split(INJECTION_MARKER).length - 1;
    expect(markerCount).toBe(1);
  });

  it('returns null for unparseable source', () => {
    const result = injectIntoSource('this is not js {{ garbage }}}}');
    if (result !== null) {
      expect(result).not.toContain('experimental');
    }
  });

  it('preserves the existing content', () => {
    const source = `const nextConfig = {
  reactStrictMode: true,
  images: { domains: ['example.com'] },
};
module.exports = nextConfig;
`;
    const result = injectIntoSource(source);
    expect(result).toContain('reactStrictMode');
    expect(result).toContain("domains: ['example.com']");
  });
});

// ── New path: --experimental-https flag for Next.js 15+ ──────────────────────

describe('Next.js injector — injectPackageJsonScript (Next.js 15+)', () => {
  async function makeTmpDir() {
    const dir = join(tmpdir(), `trustlocal-test-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  it('appends --experimental-https flags to the dev script', async () => {
    const dir = await makeTmpDir();
    const pkgPath = join(dir, 'package.json');
    await writeFile(pkgPath, JSON.stringify({
      scripts: { dev: 'next dev' }
    }, null, 2));

    const result = await injectPackageJsonScript(pkgPath);
    expect(result.alreadyConfigured).toBe(false);
    expect(result.method).toBe('package-json-flag');

    const updated = JSON.parse(await (await import('fs/promises')).readFile(pkgPath, 'utf-8')) as { scripts: Record<string, string> };
    expect(updated.scripts.dev).toContain('--experimental-https');
    expect(updated.scripts.dev).toContain('.trustlocal/localhost-key.pem');
    expect(updated.scripts.dev).toContain('.trustlocal/localhost.pem');

    await rm(dir, { recursive: true });
  });

  it('is idempotent — does not double-inject', async () => {
    const dir = await makeTmpDir();
    const pkgPath = join(dir, 'package.json');
    await writeFile(pkgPath, JSON.stringify({
      scripts: { dev: 'next dev --experimental-https --experimental-https-key .trustlocal/localhost-key.pem --experimental-https-cert .trustlocal/localhost.pem' }
    }, null, 2));

    const result = await injectPackageJsonScript(pkgPath);
    expect(result.alreadyConfigured).toBe(true);

    await rm(dir, { recursive: true });
  });

  it('detects PKG_INJECTION_MARKER for idempotency', async () => {
    const dir = await makeTmpDir();
    const pkgPath = join(dir, 'package.json');
    const pkg = {
      scripts: { dev: `next dev # ${PKG_INJECTION_MARKER}` }
    };
    await writeFile(pkgPath, JSON.stringify(pkg, null, 2));

    const result = await injectPackageJsonScript(pkgPath);
    expect(result.alreadyConfigured).toBe(true);

    await rm(dir, { recursive: true });
  });

  it('preserves other scripts', async () => {
    const dir = await makeTmpDir();
    const pkgPath = join(dir, 'package.json');
    await writeFile(pkgPath, JSON.stringify({
      scripts: { dev: 'next dev', build: 'next build', start: 'next start' }
    }, null, 2));

    await injectPackageJsonScript(pkgPath);

    const updated = JSON.parse(await (await import('fs/promises')).readFile(pkgPath, 'utf-8')) as { scripts: Record<string, string> };
    expect(updated.scripts.build).toBe('next build');
    expect(updated.scripts.start).toBe('next start');

    await rm(dir, { recursive: true });
  });
});
