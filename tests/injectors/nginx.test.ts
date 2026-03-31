import { describe, it, expect } from 'vitest';
import { injectIntoSource, INJECTION_MARKER } from '../../src/injectors/nginx';

describe('Nginx injector — injectIntoSource', () => {
  it('injects ssl directives into a simple nginx.conf', () => {
    const source = `server {
    listen 80;
    server_name localhost;

    location / {
        root /var/www/html;
    }
}
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    expect(result).toContain('listen 443 ssl');
    expect(result).toContain('ssl_certificate     .trustlocal/localhost.pem');
    expect(result).toContain('ssl_certificate_key .trustlocal/localhost-key.pem');
    expect(result).toContain(INJECTION_MARKER);
  });

  it('is idempotent — INJECTION_MARKER appears exactly once', () => {
    const source = `server {
    listen 80;
}
`;
    const firstPass = injectIntoSource(source);
    expect(firstPass).not.toBeNull();

    // Count marker occurrences
    const count = (firstPass ?? '').split(INJECTION_MARKER).length - 1;
    expect(count).toBe(1);
  });

  it('preserves existing directives', () => {
    const source = `server {
    listen 80;
    server_name example.com;
    root /var/www;
}
`;
    const result = injectIntoSource(source);
    expect(result).toContain('listen 80');
    expect(result).toContain('server_name example.com');
    expect(result).toContain('root /var/www');
  });

  it('returns null when no server block is found', () => {
    const source = `http {
    include mime.types;
}
`;
    const result = injectIntoSource(source);
    expect(result).toBeNull();
  });

  it('handles nginx.conf with multiple server blocks — injects only into the first', () => {
    const source = `server {
    listen 80;
}

server {
    listen 8080;
}
`;
    const result = injectIntoSource(source);
    expect(result).not.toBeNull();
    // Only one injection marker
    const count = (result ?? '').split(INJECTION_MARKER).length - 1;
    expect(count).toBe(1);
  });
});
