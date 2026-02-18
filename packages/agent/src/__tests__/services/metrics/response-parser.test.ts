import { describe, it, expect } from 'vitest';
import {
  extractJson,
  parseResponse,
  validateSchema,
  parseAndValidate,
} from '../../../services/metrics/response-parser.js';

describe('extractJson', () => {
  it('returns raw string when it is already valid JSON', () => {
    const json = '{"foo": 1}';
    expect(extractJson(json)).toBe(json);
  });

  it('extracts JSON from markdown code fence', () => {
    const raw = '```json\n{"foo": 1}\n```';
    expect(extractJson(raw)).toBe('{"foo": 1}');
  });

  it('extracts JSON from generic code fence', () => {
    const raw = '```\n{"foo": 1}\n```';
    expect(extractJson(raw)).toBe('{"foo": 1}');
  });

  it('extracts inline JSON from surrounding text', () => {
    const raw = 'Here is the result: {"foo": 1} end of response';
    const result = extractJson(raw);
    expect(result).toBe('{"foo": 1}');
  });

  it('throws ParseError for text with no JSON', () => {
    expect(() => extractJson('no json here')).toThrow();
  });
});

describe('parseResponse', () => {
  it('parses a valid JSON string', () => {
    const result = parseResponse('{"foo": "bar"}');
    expect(result).toEqual({ foo: 'bar' });
  });

  it('throws on invalid JSON', () => {
    expect(() => parseResponse('{invalid}')).toThrow();
  });

  it('handles JSON inside markdown fence', () => {
    const raw = '```json\n{"key": 42}\n```';
    expect(parseResponse(raw)).toEqual({ key: 42 });
  });
});

describe('validateSchema', () => {
  it('returns valid=true when all required fields present', () => {
    const data = { name: 'foo', value: 1 };
    const schema = { name: 'string', value: 'number' };
    const result = validateSchema(data, schema);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('returns valid=false when required field missing', () => {
    const data = { name: 'foo' };
    const schema = { name: 'string', value: 'number' };
    const result = validateSchema(data, schema);
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('value');
  });

  it('returns multiple errors for multiple missing fields', () => {
    const data = {};
    const schema = { name: 'string', value: 'number' };
    const result = validateSchema(data, schema);
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(2);
  });
});

describe('parseAndValidate', () => {
  it('returns typed data when JSON valid and schema matches', () => {
    const raw = '{"name": "test", "value": 99}';
    const schema = { name: 'string', value: 'number' };
    const result = parseAndValidate<{ name: string; value: number }>(raw, schema);
    expect(result.name).toBe('test');
    expect(result.value).toBe(99);
  });

  it('throws when schema validation fails', () => {
    const raw = '{"name": "test"}';
    const schema = { name: 'string', value: 'number' };
    expect(() =>
      parseAndValidate<{ name: string; value: number }>(raw, schema),
    ).toThrow();
  });
});
