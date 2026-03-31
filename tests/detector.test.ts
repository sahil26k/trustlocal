import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { detectFramework } from '../src/detector/framework';

async function createTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'trustlocal-test-'));
}

async function writeJson(dir: string, filename: string, data: unknown): Promise<void> {
  await writeFile(join(dir, filename), JSON.stringify(data, null, 2), 'utf-8');
}

describe('detectFramework', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempDir();
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('detects Next.js from package.json dependencies', async () => {
    await writeJson(tmpDir, 'package.json', {
      dependencies: { next: '14.0.0', react: '18.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nextjs');
  });

  it('detects Next.js from devDependencies', async () => {
    await writeJson(tmpDir, 'package.json', {
      devDependencies: { next: '14.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nextjs');
  });

  it('picks next.config.ts over next.config.js when both present', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { next: '14.0.0' } });
    await writeFile(join(tmpDir, 'next.config.ts'), '', 'utf-8');
    await writeFile(join(tmpDir, 'next.config.js'), '', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.configFile).toBe('next.config.ts');
  });

  it('defaults to next.config.js when no config file exists for Next.js', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { next: '14.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.configFile).toBe('next.config.js');
  });

  it('detects Vite from package.json dependencies', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { vite: '5.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('vite');
  });

  it('picks vite.config.ts when present', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { vite: '5.0.0' } });
    await writeFile(join(tmpDir, 'vite.config.ts'), '', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.configFile).toBe('vite.config.ts');
  });

  it('detects Express from package.json dependencies', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { express: '4.18.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('express');
  });

  it('detects Express from server.js presence (no package.json)', async () => {
    await writeFile(join(tmpDir, 'server.js'), 'const express = require("express");', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('express');
    expect(result.configFile).toBe('server.js');
  });

  it('detects Nginx from nginx.conf presence', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: {} });
    await writeFile(join(tmpDir, 'nginx.conf'), 'server {}', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nginx');
    expect(result.configFile).toBe('nginx.conf');
  });

  it('falls back to plain when no framework is detected', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { lodash: '4.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('plain');
  });

  it('falls back to plain with empty directory', async () => {
    const emptyDir = await createTempDir();
    try {
      const result = await detectFramework(emptyDir);
      expect(result.framework).toBe('plain');
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }
  });

  it('Next.js takes priority over Vite when both are present', async () => {
    await writeJson(tmpDir, 'package.json', {
      dependencies: { next: '14.0.0', vite: '5.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nextjs');
  });

  it('detects Astro from dependencies', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { astro: '4.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('astro');
  });

  it('detects Astro config file when present', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { astro: '4.0.0' } });
    await writeFile(join(tmpDir, 'astro.config.mjs'), '', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('astro');
    expect(result.configFile).toBe('astro.config.mjs');
  });

  it('defaults to astro.config.mjs when no config file exists for Astro', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { astro: '4.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.configFile).toBe('astro.config.mjs');
  });

  it('detects SvelteKit from @sveltejs/kit dependency', async () => {
    await writeJson(tmpDir, 'package.json', { devDependencies: { '@sveltejs/kit': '2.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('sveltekit');
  });

  it('detects Nuxt from nuxt dependency', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { nuxt: '3.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nuxt');
  });

  it('detects Nuxt config file when present', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { nuxt: '3.0.0' } });
    await writeFile(join(tmpDir, 'nuxt.config.ts'), '', 'utf-8');
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nuxt');
    expect(result.configFile).toBe('nuxt.config.ts');
  });

  it('detects Remix from @remix-run/dev dependency', async () => {
    await writeJson(tmpDir, 'package.json', { devDependencies: { '@remix-run/dev': '2.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('remix');
  });

  it('detects Fastify from fastify dependency', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { fastify: '4.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('fastify');
  });

  it('detects NestJS from @nestjs/core dependency', async () => {
    await writeJson(tmpDir, 'package.json', { dependencies: { '@nestjs/core': '10.0.0' } });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nestjs');
  });

  it('Nuxt takes priority over Vite when both are present', async () => {
    await writeJson(tmpDir, 'package.json', {
      dependencies: { nuxt: '3.0.0', vite: '5.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('nuxt');
  });

  it('SvelteKit takes priority over Vite when both are present', async () => {
    await writeJson(tmpDir, 'package.json', {
      dependencies: { '@sveltejs/kit': '2.0.0', vite: '5.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('sveltekit');
  });

  it('Astro takes priority over Vite when both are present', async () => {
    await writeJson(tmpDir, 'package.json', {
      dependencies: { astro: '4.0.0', vite: '5.0.0' },
    });
    const result = await detectFramework(tmpDir);
    expect(result.framework).toBe('astro');
  });
});
