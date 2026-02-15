import { describe, it, expect } from 'vitest';
import { sanitize } from '../../../services/security/log-sanitizer.js';

describe('log-sanitizer', () => {
  it('should redact hex strings that look like API keys (64 chars)', () => {
    const apiKey = 'a'.repeat(64);
    const input = `Agent authenticated with key ${apiKey}`;

    expect(sanitize(input)).not.toContain(apiKey);
    expect(sanitize(input)).toContain('[REDACTED]');
  });

  it('should redact Service Bus connection strings', () => {
    const connStr = 'Endpoint=sb://my-namespace.servicebus.windows.net/;SharedAccessKeyName=policy;SharedAccessKey=abc123def456==';

    expect(sanitize(connStr)).not.toContain('SharedAccessKey=abc123def456==');
    expect(sanitize(connStr)).toContain('[REDACTED]');
  });

  it('should not modify strings without secrets', () => {
    const input = 'Agent started successfully on port 3000';

    expect(sanitize(input)).toBe(input);
  });

  it('should redact Bearer tokens', () => {
    const input = 'Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.abc.def';

    expect(sanitize(input)).not.toContain('eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(sanitize(input)).toContain('[REDACTED]');
  });

  it('should handle objects by sanitizing stringified values', () => {
    const obj = { key: 'a'.repeat(64), name: 'agent-01' };
    const sanitized = sanitize(JSON.stringify(obj));

    expect(sanitized).not.toContain('a'.repeat(64));
    expect(sanitized).toContain('agent-01');
  });
});
