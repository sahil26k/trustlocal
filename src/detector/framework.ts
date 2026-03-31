import { readFile, access } from 'fs/promises';
import { join } from 'path';

export type Framework = 'nextjs' | 'vite' | 'astro' | 'sveltekit' | 'nuxt' | 'remix' | 'fastify' | 'nestjs' | 'express' | 'nginx' | 'plain';

export interface DetectionResult {
  framework: Framework;
  /** Relative path to the config file that will be injected, if applicable. */
  configFile?: string;
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readPackageJson(cwd: string): Promise<PackageJson | null> {
  try {
    const content = await readFile(join(cwd, 'package.json'), 'utf-8');
    return JSON.parse(content) as PackageJson;
  } catch {
    return null;
  }
}

function hasDependency(pkg: PackageJson, name: string): boolean {
  return !!(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]);
}

/** Find the first existing file among candidates (relative to cwd). */
async function findFirstExisting(cwd: string, candidates: string[]): Promise<string | undefined> {
  for (const candidate of candidates) {
    if (await fileExists(join(cwd, candidate))) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Detect the project framework by scanning package.json and the filesystem.
 * Returns the framework type and the config file that should be injected into.
 */
export async function detectFramework(cwd: string): Promise<DetectionResult> {
  const pkg = await readPackageJson(cwd);

  // ── Next.js ────────────────────────────────────────────────────────────────
  if (pkg && hasDependency(pkg, 'next')) {
    const configFile = await findFirstExisting(cwd, [
      'next.config.ts',
      'next.config.js',
      'next.config.mjs',
    ]);
    return { framework: 'nextjs', configFile: configFile ?? 'next.config.js' };
  }

  // ── Nuxt (before Vite — Nuxt also has Vite) ────────────────────────────────
  if (pkg && hasDependency(pkg, 'nuxt')) {
    const configFile = await findFirstExisting(cwd, [
      'nuxt.config.ts',
      'nuxt.config.js',
    ]);
    return { framework: 'nuxt', configFile: configFile ?? 'nuxt.config.ts' };
  }

  // ── Remix (before Vite — Remix uses Vite internally) ──────────────────────
  if (pkg && hasDependency(pkg, '@remix-run/dev')) {
    const configFile = await findFirstExisting(cwd, [
      'vite.config.ts',
      'vite.config.js',
    ]);
    return { framework: 'remix', configFile: configFile ?? 'vite.config.ts' };
  }

  // ── SvelteKit (before Vite — SvelteKit uses Vite internally) ──────────────
  if (pkg && hasDependency(pkg, '@sveltejs/kit')) {
    const configFile = await findFirstExisting(cwd, [
      'vite.config.ts',
      'vite.config.js',
    ]);
    return { framework: 'sveltekit', configFile: configFile ?? 'vite.config.ts' };
  }

  // ── Astro (before Vite — Astro uses Vite internally) ──────────────────────
  if (pkg && hasDependency(pkg, 'astro')) {
    const configFile = await findFirstExisting(cwd, [
      'astro.config.mjs',
      'astro.config.ts',
      'astro.config.js',
    ]);
    return { framework: 'astro', configFile: configFile ?? 'astro.config.mjs' };
  }

  // ── Vite ──────────────────────────────────────────────────────────────────
  if (pkg && hasDependency(pkg, 'vite')) {
    const configFile = await findFirstExisting(cwd, [
      'vite.config.ts',
      'vite.config.js',
      'vite.config.mts',
      'vite.config.mjs',
    ]);
    return { framework: 'vite', configFile: configFile ?? 'vite.config.ts' };
  }

  // ── NestJS ─────────────────────────────────────────────────────────────────
  if (pkg && hasDependency(pkg, '@nestjs/core')) {
    return { framework: 'nestjs' };
  }

  // ── Fastify ────────────────────────────────────────────────────────────────
  if (pkg && hasDependency(pkg, 'fastify')) {
    return { framework: 'fastify' };
  }

  // ── Express / Node ─────────────────────────────────────────────────────────
  if (pkg && hasDependency(pkg, 'express')) {
    const serverFile = await findFirstExisting(cwd, ['server.ts', 'server.js', 'app.ts', 'app.js']);
    return { framework: 'express', configFile: serverFile };
  }

  // server.js without express in package.json
  if (await fileExists(join(cwd, 'server.js'))) {
    return { framework: 'express', configFile: 'server.js' };
  }

  // ── Nginx ──────────────────────────────────────────────────────────────────
  if (await fileExists(join(cwd, 'nginx.conf'))) {
    return { framework: 'nginx', configFile: 'nginx.conf' };
  }

  // ── Plain fallback ─────────────────────────────────────────────────────────
  return { framework: 'plain' };
}

/** Human-readable name for display in the terminal. */
export function frameworkDisplayName(framework: Framework): string {
  const names: Record<Framework, string> = {
    nextjs: 'Next.js',
    vite: 'Vite',
    astro: 'Astro',
    sveltekit: 'SvelteKit',
    nuxt: 'Nuxt',
    remix: 'Remix',
    fastify: 'Fastify',
    nestjs: 'NestJS',
    express: 'Express / Node',
    nginx: 'Nginx',
    plain: 'Plain (no framework detected)',
  };
  return names[framework];
}
