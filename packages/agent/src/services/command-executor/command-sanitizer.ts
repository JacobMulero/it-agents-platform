const INJECTION_PATTERNS = [
  /;/,           // command chaining
  /&&/,          // AND chaining
  /\|\|/,        // OR chaining
  /`/,           // backtick execution
  /\$\(/,        // subshell execution
  /\|/,          // pipe
  />/,           // output redirection
  /</,           // input redirection
];

const DENIED_COMMANDS = [
  'rm -rf /',
  'rm -rf /*',
  'mkfs',
  'dd if=',
  'shutdown',
  'reboot',
  'halt',
  'init 0',
  'init 6',
  ':(){:|:&};:',  // fork bomb
];

export interface SanitizeResult {
  valid: boolean;
  reason?: string;
}

export function sanitizeCommand(command: string): SanitizeResult {
  if (!command || command.trim().length === 0) {
    return { valid: false, reason: 'Command is empty' };
  }

  const trimmed = command.trim();

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { valid: false, reason: `Command injection detected: contains forbidden pattern` };
    }
  }

  const lower = trimmed.toLowerCase();
  for (const denied of DENIED_COMMANDS) {
    if (lower.startsWith(denied.toLowerCase())) {
      return { valid: false, reason: `Command denied: matches denylist` };
    }
  }

  return { valid: true };
}
