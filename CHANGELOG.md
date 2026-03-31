# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] — 2026-04-01

### Added
- **6 new frameworks**: Astro, SvelteKit, Nuxt, Remix, Fastify, NestJS — now covers ~90% of the modern JS ecosystem
- **`trustlocal remove`** — cleanly uninstalls everything trustlocal added (certs, config injections, `.env` entries, `.gitignore` entries). Supports `--yes` to skip confirmation
- **`trustlocal doctor`** — 10-point diagnostic that checks Node version, mkcert install, local CA trust, cert files, cert expiry, config injection, `NODE_EXTRA_CA_CERTS`, `.gitignore`, and openssl. Suggests a fix for each issue found

### Changed
- Framework detection now correctly prioritises Vite-based frameworks (Nuxt, Remix, SvelteKit, Astro) over bare Vite
- `status` command now marks Fastify and NestJS as "uses .env" (same as Express) instead of warning about missing config injection

## [0.1.5] — 2026-03-31

### Fixed
- Windows: `checkMkcert()` now calls `refreshWindowsPath()` before probing for the binary, so mkcert installed via winget/choco/scoop in a previous session is found in new terminal processes (fixes `sync` reporting "mkcert not found" after a winget install)

## [0.1.3] — 2026-03-31

### Fixed
- Windows: PATH registry refresh after winget/choco/scoop install so `mkcert -install` no longer fails with "not recognized" in the same run
- Success message no longer assumes port 3000 — removed hardcoded port entirely

### Changed
- `trustlocal.json` field renamed `version` → `schemaVersion` to avoid confusion with the npm package version

## [0.1.2] — 2026-03-31

### Added
- Windows auto-install via winget → choco → scoop → direct binary download fallback
- macOS auto-install fallback to direct binary download when Homebrew is not present
- `checkMkcert()` now prepends trustlocal's own bin dir to PATH so a previously downloaded binary is always found in new terminal sessions

### Fixed
- Success message no longer hardcodes port 3000; detects `PORT` from `.env` and falls back to framework defaults

## [0.1.1] — 2026-03-31

### Changed
- `schemaVersion: "1"` in `trustlocal.json` (was `version`)

## [0.1.0] — 2026-03-31

### Added
- `trustlocal init` — detect framework, install mkcert, generate certs, inject HTTPS config, update `.env` and `.gitignore`, write `trustlocal.json`
- `trustlocal sync` — onboard teammates from existing `trustlocal.json`
- `trustlocal renew` — regenerate expiring certificates
- `trustlocal status` — coloured OK/WARNING/ERROR health check
- Framework support: Next.js, Vite, Express/Node, Nginx, Plain fallback
- AST-based HTTPS config injection for Next.js and Vite (idempotent, backup before mutation)
- mkcert auto-install for macOS (Homebrew) and Linux (apt + direct download)
- Automatic `.gitignore` update before cert files are written
