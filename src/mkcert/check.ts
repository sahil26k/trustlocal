import { execSync } from 'child_process';
import { join } from 'path';
import { homedir, platform } from 'os';

export interface MkcertInfo {
  installed: boolean;
  version?: string;
  caRoot?: string;
}

/**
 * The directory trustlocal uses when it downloads the mkcert binary directly.
 * Mirrors the value in install.ts.
 */
function trustlocalBinDir(): string {
  return platform() === 'win32'
    ? join(homedir(), '.trustlocal', 'bin')
    : join(homedir(), '.local', 'bin');
}

/**
 * Ensure the trustlocal bin dir is in PATH for this process.
 * This makes a previously downloaded mkcert binary visible to execSync calls
 * even when the user has not added the directory to their system PATH.
 */
function prependTrustlocalBin(): void {
  const dir = trustlocalBinDir();
  const sep = platform() === 'win32' ? ';' : ':';
  const current = process.env['PATH'] ?? '';
  if (!current.includes(dir)) {
    process.env['PATH'] = `${dir}${sep}${current}`;
  }
}

/**
 * On Windows, read PATH from both HKLM and HKCU registry keys and merge into
 * the current process environment. This is necessary because winget, choco,
 * and scoop update the registry PATH — but a new process inheriting from an
 * older parent process will not see those changes without this refresh.
 */
function refreshWindowsPath(): void {
  if (platform() !== 'win32') return;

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
  const merged = [systemPath, userPath, process.env['PATH'] ?? '']
    .filter(Boolean)
    .join(';');
  process.env['PATH'] = merged;
}

/** Check whether mkcert is installed and return version + CA root path. */
export function checkMkcert(): MkcertInfo {
  // On Windows, pull registry PATH so winget/choco/scoop installs are visible
  refreshWindowsPath();
  // Ensure any binary trustlocal previously downloaded is discoverable
  prependTrustlocalBin();

  try {
    const version = execSync('mkcert --version', {
      encoding: 'utf-8',
      stdio: 'pipe',
    }).trim();
    const caRoot = execSync('mkcert -CAROOT', {
      encoding: 'utf-8',
      stdio: 'pipe',
    }).trim();
    return { installed: true, version, caRoot };
  } catch {
    return { installed: false };
  }
}

/**
 * Returns the local CA root directory from mkcert.
 * Throws if mkcert is not installed.
 */
export function getMkcertCARoot(): string {
  refreshWindowsPath();
  prependTrustlocalBin();
  try {
    return execSync('mkcert -CAROOT', {
      encoding: 'utf-8',
      stdio: 'pipe',
    }).trim();
  } catch {
    throw new Error('mkcert is not installed or not in PATH. Run: npx trustlocal init');
  }
}
