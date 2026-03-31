#!/usr/bin/env node
/**
 * trustlocal — One command. HTTPS everywhere. Zero config.
 *
 * CLI entry point. Sets up commander with all four sub-commands.
 */

import { Command } from 'commander';
import { runInit } from './commands/init';
import { runSync } from './commands/sync';
import { runRenew } from './commands/renew';
import { runStatus } from './commands/status';
import { runRemove } from './commands/remove';
import { runDoctor } from './commands/doctor';

const program = new Command();

program
  .name('trustlocal')
  .description('Automate local HTTPS setup using mkcert. One command — certs generated, framework configured, teammates synced.')
  .version('0.1.0');

// ── init ─────────────────────────────────────────────────────────────────────
program
  .command('init')
  .description(
    'Set up local HTTPS for this project.\n' +
    '  Installs mkcert if needed, detects your framework, generates trusted certs,\n' +
    '  injects HTTPS config, and writes trustlocal.json for teammates to use.'
  )
  .option('--domains <domains>', 'Comma-separated extra domains to include (e.g. myapp.local)', (val) =>
    val.split(',').map((d) => d.trim())
  )
  .option('--force', 'Re-initialise even if trustlocal.json already exists')
  .option('--dry-run', 'Preview what would happen without writing any files')
  .action(async (opts: { domains?: string[]; force?: boolean; dryRun?: boolean }) => {
    await runInit({
      domains: opts.domains,
      force: opts.force,
      dryRun: opts.dryRun,
    }).catch(handleError);
  });

// ── sync ──────────────────────────────────────────────────────────────────────
program
  .command('sync')
  .description(
    'Set up HTTPS on a new machine for an existing project.\n' +
    '  Reads trustlocal.json, generates fresh certs (no key sharing),\n' +
    '  and re-injects config identically. Run after cloning a repo.'
  )
  .action(async () => {
    await runSync().catch(handleError);
  });

// ── renew ─────────────────────────────────────────────────────────────────────
program
  .command('renew')
  .description(
    'Renew expiring certificates.\n' +
    '  Certificates expire after 2 years. Deletes old certs and generates fresh ones.\n' +
    '  Config files are not touched — cert paths remain the same.'
  )
  .option('--force', 'Renew even if the cert has more than 30 days remaining')
  .action(async (opts: { force?: boolean }) => {
    await runRenew({ force: opts.force }).catch(handleError);
  });

// ── status ────────────────────────────────────────────────────────────────────
program
  .command('status')
  .description(
    'Show the current HTTPS setup status for this project.\n' +
    '  Checks cert expiry, config injection, NODE_EXTRA_CA_CERTS, and .gitignore.\n' +
    '  Prints OK / WARNING / ERROR for each check.'
  )
  .action(async () => {
    await runStatus().catch(handleError);
  });

// ── remove ────────────────────────────────────────────────────────────────────
program
  .command('remove')
  .description(
    'Remove all trustlocal HTTPS config from this project.\n' +
    '  Deletes certificates, removes config injections, cleans up .env and .gitignore.'
  )
  .option('--yes', 'Skip confirmation prompt')
  .action(async (opts: { yes?: boolean }) => {
    await runRemove({ yes: opts.yes }).catch(handleError);
  });

// ── doctor ────────────────────────────────────────────────────────────────────
program
  .command('doctor')
  .description(
    'Run diagnostics on your trustlocal setup.\n' +
    '  Checks mkcert, certificates, config injection, .env, and .gitignore.\n' +
    '  Suggests fixes for any issues found.'
  )
  .action(async () => {
    await runDoctor().catch(handleError);
  });

function handleError(err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n  ✗  ${message}\n`);
  process.exit(1);
}

program.parse(process.argv);
