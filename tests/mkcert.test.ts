import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock child_process before importing modules that use it
vi.mock('child_process', () => ({
  execSync: vi.fn(),
}));

// Mock os.platform() to always return 'linux' so refreshWindowsPath() is a no-op
vi.mock('os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('os')>();
  return {
    ...actual,
    platform: vi.fn(() => 'linux'),
  };
});

import { execSync } from 'child_process';
import { checkMkcert, getMkcertCARoot } from '../src/mkcert/check';

const mockExecSync = vi.mocked(execSync);

describe('checkMkcert', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns installed:true when mkcert is in PATH', () => {
    mockExecSync
      .mockReturnValueOnce('v1.4.4\n' as unknown as Buffer) // --version
      .mockReturnValueOnce('/home/user/.local/share/mkcert\n' as unknown as Buffer); // -CAROOT

    const info = checkMkcert();
    expect(info.installed).toBe(true);
    expect(info.version).toBe('v1.4.4');
    expect(info.caRoot).toBe('/home/user/.local/share/mkcert');
  });

  it('returns installed:false when mkcert throws', () => {
    mockExecSync.mockImplementation(() => {
      throw new Error('command not found: mkcert');
    });

    const info = checkMkcert();
    expect(info.installed).toBe(false);
    expect(info.version).toBeUndefined();
  });

  it('calls mkcert --version first', () => {
    mockExecSync
      .mockReturnValueOnce('v1.4.4\n' as unknown as Buffer)
      .mockReturnValueOnce('/tmp/caroot\n' as unknown as Buffer);

    checkMkcert();

    expect(mockExecSync).toHaveBeenCalledWith('mkcert --version', expect.any(Object));
  });
});

describe('getMkcertCARoot', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns the CA root path', () => {
    mockExecSync.mockReturnValueOnce('/home/user/.local/share/mkcert\n' as unknown as Buffer);
    const caRoot = getMkcertCARoot();
    expect(caRoot).toBe('/home/user/.local/share/mkcert');
  });

  it('throws when mkcert is not installed', () => {
    mockExecSync.mockImplementation(() => {
      throw new Error('command not found');
    });
    expect(() => getMkcertCARoot()).toThrow('mkcert is not installed');
  });
});
