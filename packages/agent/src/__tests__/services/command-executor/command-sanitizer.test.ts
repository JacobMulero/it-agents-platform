import { describe, it, expect } from 'vitest';
import { sanitizeCommand } from '../../../services/command-executor/command-sanitizer.js';

describe('command-sanitizer', () => {
  it('should accept simple command', () => {
    expect(sanitizeCommand('ls -la /tmp')).toEqual({ valid: true });
  });

  it('should accept hostname command', () => {
    expect(sanitizeCommand('hostname')).toEqual({ valid: true });
  });

  it('should reject command with semicolon (chaining)', () => {
    const result = sanitizeCommand('ls; rm -rf /');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('injection');
  });

  it('should reject command with && (AND chaining)', () => {
    expect(sanitizeCommand('ls && cat /etc/passwd').valid).toBe(false);
  });

  it('should reject command with $() (subshell)', () => {
    expect(sanitizeCommand('echo $(whoami)').valid).toBe(false);
  });

  it('should reject command with backticks', () => {
    expect(sanitizeCommand('echo `whoami`').valid).toBe(false);
  });

  it('should reject command with pipe', () => {
    expect(sanitizeCommand('cat /etc/passwd | grep root').valid).toBe(false);
  });

  it('should reject command with redirection', () => {
    expect(sanitizeCommand('echo bad > /etc/hosts').valid).toBe(false);
  });

  it('should reject denied command rm -rf /', () => {
    const result = sanitizeCommand('rm -rf /');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('denylist');
  });

  it('should reject shutdown', () => {
    expect(sanitizeCommand('shutdown -h now').valid).toBe(false);
  });

  it('should reject empty command', () => {
    expect(sanitizeCommand('').valid).toBe(false);
  });
});
