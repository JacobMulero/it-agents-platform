import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { z } from 'zod';
import { validateEnv } from '../config/env-validator.js';

describe('validateEnv', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('should throw when a required variable is missing', () => {
    delete process.env.DB_HOST;
    const schema = z.object({
      DB_HOST: z.string().min(1),
    });

    expect(() => validateEnv(schema)).toThrow('DB_HOST');
  });

  it('should treat empty strings as missing', () => {
    process.env.DB_PORT = '';
    const schema = z.object({
      DB_PORT: z.string().min(1),
    });

    expect(() => validateEnv(schema)).toThrow('DB_PORT');
  });

  it('should return typed config when all variables are valid', () => {
    process.env.DB_HOST = 'localhost';
    process.env.DB_PORT = '5432';
    const schema = z.object({
      DB_HOST: z.string().min(1),
      DB_PORT: z.string().min(1),
    });

    const config = validateEnv(schema);
    expect(config.DB_HOST).toBe('localhost');
    expect(config.DB_PORT).toBe('5432');
  });

  it('should list all missing variables in the error message', () => {
    delete process.env.VAR_A;
    delete process.env.VAR_B;
    const schema = z.object({
      VAR_A: z.string().min(1),
      VAR_B: z.string().min(1),
    });

    expect(() => validateEnv(schema)).toThrow('VAR_A');
    expect(() => validateEnv(schema)).toThrow('VAR_B');
  });

  it('should support numeric coercion', () => {
    process.env.PORT = '3000';
    const schema = z.object({
      PORT: z.coerce.number().int().positive(),
    });

    const config = validateEnv(schema);
    expect(config.PORT).toBe(3000);
  });
});
