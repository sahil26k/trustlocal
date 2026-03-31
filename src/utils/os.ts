import { platform } from 'os';

export type OS = 'macos' | 'linux' | 'windows' | 'unknown';

export function detectOS(): OS {
  const p = platform();
  if (p === 'darwin') return 'macos';
  if (p === 'linux') return 'linux';
  if (p === 'win32') return 'windows';
  return 'unknown';
}

export function isCI(): boolean {
  return (
    process.env['CI'] === 'true' ||
    process.env['CONTINUOUS_INTEGRATION'] === 'true' ||
    process.env['GITHUB_ACTIONS'] === 'true' ||
    process.env['TRAVIS'] === 'true' ||
    process.env['CIRCLECI'] === 'true' ||
    process.env['JENKINS_URL'] !== undefined
  );
}
