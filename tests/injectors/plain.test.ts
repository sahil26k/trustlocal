import { describe, it, expect, vi } from 'vitest';
import { printPlainInstructions } from '../../src/injectors/plain';

describe('Plain fallback injector', () => {
  it('prints instructions without throwing', () => {
    // Just ensure the function runs without error
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(() => printPlainInstructions()).not.toThrow();
    consoleSpy.mockRestore();
  });

  it('mentions the cert directory in output', () => {
    const lines: string[] = [];
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((msg: string) => {
      lines.push(String(msg ?? ''));
    });

    printPlainInstructions('.trustlocal');
    consoleSpy.mockRestore();

    const output = lines.join('\n');
    expect(output).toContain('.trustlocal');
    expect(output).toContain('localhost.pem');
    expect(output).toContain('localhost-key.pem');
  });

  it('accepts a custom cert directory', () => {
    const lines: string[] = [];
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((msg: string) => {
      lines.push(String(msg ?? ''));
    });

    printPlainInstructions('custom/certs');
    consoleSpy.mockRestore();

    const output = lines.join('\n');
    expect(output).toContain('custom/certs');
  });
});
