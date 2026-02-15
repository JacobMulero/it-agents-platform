const DEFAULT_MAX_BYTES = 1024 * 1024; // 1MB

export function limitOutput(output: string, maxBytes: number = DEFAULT_MAX_BYTES): string {
  const buffer = Buffer.from(output, 'utf-8');
  if (buffer.length <= maxBytes) return output;

  const truncated = buffer.subarray(0, maxBytes).toString('utf-8');
  return truncated + `\n[OUTPUT TRUNCATED - exceeded ${maxBytes} bytes]`;
}
