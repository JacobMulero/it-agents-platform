export class ParseError extends Error {
  constructor(message: string, public readonly raw: string) {
    super(message);
    this.name = 'ParseError';
  }
}

export function extractJson(raw: string): string {
  const trimmed = raw.trim();

  // 1. Check for markdown code fence
  const fenceMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }

  // 2. Try direct JSON parse
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return trimmed;
  }

  // 3. Find first { and last } in text
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  throw new ParseError(`No JSON found in response`, raw);
}

export function parseResponse(raw: string): unknown {
  const jsonStr = extractJson(raw);
  try {
    return JSON.parse(jsonStr);
  } catch (err) {
    throw new ParseError(
      `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`,
      raw,
    );
  }
}

export function validateSchema(
  data: unknown,
  schema: Record<string, unknown>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const obj = data as Record<string, unknown>;

  for (const key of Object.keys(schema)) {
    if (!(key in obj) || obj[key] === undefined || obj[key] === null) {
      errors.push(`Missing required field: "${key}"`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function parseAndValidate<T>(
  raw: string,
  schema: Record<string, unknown>,
): T {
  const data = parseResponse(raw);
  const { valid, errors } = validateSchema(data, schema);
  if (!valid) {
    throw new ParseError(
      `Schema validation failed: ${errors.join('; ')}`,
      raw,
    );
  }
  return data as T;
}
