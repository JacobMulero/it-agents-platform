// Patterns that match secrets in log output
const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  // Hex strings >= 64 chars (API keys, hashes)
  { regex: /\b[0-9a-f]{64,}\b/gi, replacement: '[REDACTED]' },
  // Service Bus connection strings
  { regex: /SharedAccessKey=[^;"\s]+/gi, replacement: 'SharedAccessKey=[REDACTED]' },
  // Endpoint connection strings
  { regex: /Endpoint=sb:\/\/[^;"\s]+/gi, replacement: 'Endpoint=[REDACTED]' },
  // Bearer tokens
  { regex: /Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, replacement: 'Bearer [REDACTED]' },
  // Generic password/secret key-value patterns
  { regex: /(password|secret|api_key|apikey|access_key|token)["']?\s*[:=]\s*["']?[^\s"',}]+/gi, replacement: '$1=[REDACTED]' },
];

export function sanitize(input: string): string {
  let result = input;
  for (const { regex, replacement } of SECRET_PATTERNS) {
    result = result.replace(regex, replacement);
  }
  return result;
}
