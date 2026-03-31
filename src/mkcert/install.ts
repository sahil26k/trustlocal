/**
 * mkcert auto-installer
 *
 * Install order per OS:
 *  macOS   → brew  → direct binary download (GitHub releases)
 *  Linux   → apt   → direct binary download
 *  Windows → winget → choco → scoop → direct binary download
 *
 * The direct download is the universal fallback that requires no package
 * manager. It downloads the mkcert binary from the official GitHub releases
 * page using Node's built-in https module (no extra dependencies).
 *
 * After installation the binary dir is prepended to process.env.PATH so the
 * rest of the current process can immediately call mkcert.
 */

import { execSync } from 'child_process';
import * as https from 'https';
import { createWriteStream, chmodSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir, platform } from 'os';
import { detectOS, isCI, type OS } from '../utils/os';
import { logger } from '../utils/logger';

// ── GitHub release constants ──────────────────────────────────────────────────

const GITHUB_API_URL = 'https://api.github.com/repos/FiloSottile/mkcert/releases/latest';

interface GithubRelease {
  tag_name: string;
}

/** Resolve the binary download URL for this OS/arch from a release tag. */
function binaryUrl(tag: string): string {
  const version = tag.replace(/^v/, '');
  const p = platform();

  if (p === 'darwin') {
    return `https://github.com/FiloSottile/mkcert/releases/download/${tag}/mkcert-v${version}-darwin-amd64`;
  }
  if (p === 'win32') {
    return `https://github.com/FiloSottile/mkcert/releases/download/${tag}/mkcert-v${version}-windows-amd64.exe`;
  }
  // linux — default to amd64
  return `https://github.com/FiloSottile/mkcert/releases/download/${tag}/mkcert-v${version}-linux-amd64`;
}

/** Local directory where the downloaded binary will be stored. */
function localBinDir(): string {
  if (platform() === 'win32') {
    return join(homedir(), '.trustlocal', 'bin');
  }
  return join(homedir(), '.local', 'bin');
}

/** Full path to the mkcert binary that trustlocal will install. */
function localBinaryPath(): string {
  const dir = localBinDir();
  return platform() === 'win32' ? join(dir, 'mkcert.exe') : join(dir, 'mkcert');
}

// ── Network helpers ────────────────────────────────────────────────────────────

function httpsGet(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'trustlocal-cli' } }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        const location = res.headers.location;
        if (location) {
          httpsGet(location).then(resolve).catch(reject);
          return;
        }
      }
      let data = '';
      res.on('data', (chunk: Buffer) => (data += chunk.toString()));
      res.on('end', () => resolve(data));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const follow = (target: string): void => {
      https.get(target, { headers: { 'User-Agent': 'trustlocal-cli' } }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          const location = res.headers.location;
          if (location) { follow(location); return; }
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode ?? 'unknown'} downloading mkcert binary`));
          return;
        }
        const file = createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => { file.close(); resolve(); });
        file.on('error', reject);
      }).on('error', reject);
    };
    follow(url);
  });
}

// ── Direct binary download ────────────────────────────────────────────────────

async function downloadMkcert(): Promise<void> {
  logger.step('Fetching latest mkcert release from GitHub...');

  let tag: string;
  try {
    const body = await httpsGet(GITHUB_API_URL);
    const release = JSON.parse(body) as GithubRelease;
    tag = release.tag_name;
  } catch {
    throw new Error(
      'Could not fetch mkcert release info from GitHub. Check your internet connection.'
    );
  }

  const url = binaryUrl(tag);
  const binDir = localBinDir();
  const dest = localBinaryPath();

  logger.step(`Downloading mkcert ${tag}...`);
  mkdirSync(binDir, { recursive: true });
  await downloadFile(url, dest);

  // Make executable on Unix
  if (platform() !== 'win32') {
    chmodSync(dest, 0o755);
  }

  // Prepend to PATH so the rest of this process can find mkcert immediately
  process.env['PATH'] = `${binDir}${process.platform === 'win32' ? ';' : ':'}${process.env['PATH'] ?? ''}`;

  logger.success(`mkcert ${tag} downloaded → ${dest}`);
}

// ── OS-specific installers ────────────────────────────────────────────────────

function tryExec(cmd: string): boolean {
  try {
    execSync(cmd, { stdio: 'inherit' });
    return true;
  } catch {
    return false;
  }
}

/**
 * On Windows, package managers (winget, choco, scoop) write the new binary
 * path to the registry but do NOT update the current process's PATH — they
 * print "restart your shell" instead. This function reads the user and system
 * PATH entries directly from the registry and applies them to process.env.PATH
 * so that subsequent execSync('mkcert ...') calls succeed without a restart.
 */
function refreshWindowsPath(): void {
  try {
    const readReg = (key: string, value: string): string => {
      try {
        const out = execSync(`reg query "${key}" /v ${value}`, {
          encoding: 'utf-8',
          stdio: 'pipe',
        });
        const match = new RegExp(`${value}\\s+REG(?:_EXPAND)?_SZ\\s+(.+)`).exec(out);
        return match?.[1]?.trim() ?? '';
      } catch {
        return '';
      }
    };

    const systemPath = readReg(
      'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
      'Path'
    );
    const userPath = readReg('HKCU\\Environment', 'Path');

    // Merge registry paths with current PATH (keep existing entries too)
    const merged = [systemPath, userPath, process.env['PATH'] ?? '']
      .filter(Boolean)
      .join(';');
    process.env['PATH'] = merged;
  } catch {
    // Registry read failed — not fatal, PATH just won't be refreshed
  }
}

async function installMacOS(): Promise<void> {
  if (tryExec('brew install mkcert')) {
    tryExec('brew install nss'); // Firefox support — non-fatal if it fails
    return;
  }
  logger.warn('Homebrew not found — falling back to direct download...');
  await downloadMkcert();
}

async function installLinux(): Promise<void> {
  // nss tools for Chrome/Firefox trust — non-fatal
  tryExec('sudo apt-get install -y libnss3-tools 2>/dev/null');
  await downloadMkcert();
}

async function installWindows(): Promise<void> {
  // winget — built into Windows 10 1809+ and all Windows 11
  if (tryExec('winget install --id FiloSottile.mkcert --accept-package-agreements --accept-source-agreements')) {
    refreshWindowsPath(); // winget modifies registry PATH but not the current process
    return;
  }
  // choco
  if (tryExec('choco install mkcert -y')) {
    refreshWindowsPath();
    return;
  }
  // scoop
  if (tryExec('scoop install mkcert')) {
    refreshWindowsPath();
    return;
  }
  // Universal fallback — downloadMkcert already patches process.env.PATH itself
  logger.warn('No package manager found (winget/choco/scoop) — falling back to direct download...');
  await downloadMkcert();
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Auto-install mkcert for the detected OS.
 * Always has a fallback that requires no package manager.
 * In CI environments, prints instructions and returns without throwing.
 */
export async function installMkcert(): Promise<void> {
  const os = detectOS();

  if (isCI()) {
    logger.warn('CI environment detected — skipping mkcert auto-install.');
    logger.info('Run `mkcert -install` manually before using trustlocal.');
    printManualInstructions(os);
    return;
  }

  logger.step('Installing mkcert...');

  try {
    if (os === 'macos') {
      await installMacOS();
    } else if (os === 'linux') {
      await installLinux();
    } else if (os === 'windows') {
      await installWindows();
    } else {
      await downloadMkcert(); // best-effort on unknown OS
    }
    logger.success('mkcert installed');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Failed to install mkcert: ${message}`);
    logger.blank();
    logger.info('Install manually:');
    printManualInstructions(os);
    throw new Error('mkcert installation failed');
  }
}

function printManualInstructions(os: OS): void {
  if (os === 'macos') {
    logger.info('  brew install mkcert');
    logger.info('  brew install nss   # required for Firefox');
  } else if (os === 'linux') {
    logger.info('  sudo apt install libnss3-tools');
    logger.info('  # Then download mkcert from:');
    logger.info('  # https://github.com/FiloSottile/mkcert/releases');
  } else if (os === 'windows') {
    logger.info('  winget install FiloSottile.mkcert');
    logger.info('  # or: choco install mkcert');
    logger.info('  # or: https://github.com/FiloSottile/mkcert/releases');
  } else {
    logger.info('  Visit: https://github.com/FiloSottile/mkcert#installation');
  }
}
