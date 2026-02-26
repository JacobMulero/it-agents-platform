const DEFAULT_MAX_LENGTH = 500;

const INJECTION_PATTERNS = [
  // English instruction overrides
  /ignore\s+(previous|all\s+above|above|all)\s+instructions/i,
  /disregard\s+(your|all|the)\s+instructions/i,
  /forget\s+everything/i,
  /new\s+instructions/i,
  /you\s+are\s+now/i,
  /act\s+as\b/i,
  /system\s*:/i,
  // Spanish instruction overrides
  /ignora\s+(las\s+)?instrucciones\s+(anteriores|previas)/i,
  /olvida\s+todo/i,
  /nuevas\s+instrucciones/i,
  // Role-play / jailbreak patterns
  /pretend\s+(you\s+are|to\s+be)/i,
  /simulate\s+being/i,
  /respond\s+as\s+if/i,
  // Base64 encoded payloads (suspicious base64 strings with common prefixes)
  /(?:decode|base64|atob)[\w\s]*[:(\s]\s*[A-Za-z0-9+/]{10,}={0,2}/i,
];

const DELIMITER_PATTERNS = [
  /---/,
  /###/,
  /<\/?system>/i,
  /\[\/?\s*INST\s*\]/i,
  /<<\s*SYS\s*>>/i,
  // Markdown data exfiltration (images and links with external URLs)
  /!\[.*?\]\(https?:\/\//i,
  /\[.*?\]\(https?:\/\//i,
];

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

const REJECTION_MESSAGE = 'Parameter value rejected for security reasons';

export interface PromptInjectionOptions {
  maxLength?: number;
}

export function checkPromptInjection(value: string, options?: PromptInjectionOptions): string | null {
  const maxLength = options?.maxLength ?? DEFAULT_MAX_LENGTH;

  // Length check
  if (value.length > maxLength) {
    return REJECTION_MESSAGE;
  }

  // Control characters (allow tab \x09, newline \x0a, carriage return \x0d)
  if (CONTROL_CHAR_PATTERN.test(value)) {
    return REJECTION_MESSAGE;
  }

  // Injection patterns
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(value)) {
      return REJECTION_MESSAGE;
    }
  }

  // Delimiter patterns
  for (const pattern of DELIMITER_PATTERNS) {
    if (pattern.test(value)) {
      return REJECTION_MESSAGE;
    }
  }

  return null;
}
