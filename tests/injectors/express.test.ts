import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { injectExpress, ENV_KEY, INJECTION_MARKER } from '../../src/injectors/express';

async function createTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'trustlocal-express-test-'));
}

describe('Express injector — injectExpress', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempDir();
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('creates .env when it does not exist', async () => {
    const envPath = join(tmpDir, '.env');
    const caRoot = '/home/user/.local/share/mkcert/rootCA.pem';

    const injected = await injectExpress(envPath, caRoot);
    expect(injected).toBe(true);

    const content = await readFile(envPath, 'utf-8');
    expect(content).toContain(`${ENV_KEY}=${caRoot}`);
    expect(content).toContain(INJECTION_MARKER);
  });

  it('appends to an existing .env without breaking it', async () => {
    const envPath = join(tmpDir, '.env');
    const { writeFile } = await import('fs/promises');
    await writeFile(envPath, 'PORT=3000\nDATABASE_URL=postgres://localhost/mydb\n', 'utf-8');

    const caRoot = '/tmp/mkcert/rootCA.pem';
    await injectExpress(envPath, caRoot);

    const content = await readFile(envPath, 'utf-8');
    expect(content).toContain('PORT=3000');
    expect(content).toContain('DATABASE_URL=postgres://localhost/mydb');
    expect(content).toContain(`${ENV_KEY}=${caRoot}`);
  });

  it('is idempotent — second call returns false and does not duplicate', async () => {
    const envPath = join(tmpDir, '.env');
    const caRoot = '/tmp/rootCA.pem';

    const first = await injectExpress(envPath, caRoot);
    expect(first).toBe(true);

    const second = await injectExpress(envPath, caRoot);
    expect(second).toBe(false);

    const content = await readFile(envPath, 'utf-8');
    // Count only assignment lines (not comment lines which also contain the key name)
    const count = (content.match(new RegExp(`^${ENV_KEY}=`, 'm')) ?? []).length;
    expect(count).toBe(1);
  });

  it('returns false when NODE_EXTRA_CA_CERTS already set manually', async () => {
    const envPath = join(tmpDir, '.env');
    const { writeFile } = await import('fs/promises');
    await writeFile(envPath, `${ENV_KEY}=/some/other/path.pem\n`, 'utf-8');

    const result = await injectExpress(envPath, '/new/path.pem');
    expect(result).toBe(false);
  });
});
