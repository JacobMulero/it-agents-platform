import type { ZodObject, ZodRawShape } from 'zod';

/**
 * Validates process.env against a Zod schema.
 * Throws a descriptive error if validation fails.
 * Returns a fully typed configuration object on success.
 */
export function validateEnv<T extends ZodRawShape>(
  schema: ZodObject<T>,
): ReturnType<ZodObject<T>['parse']> {
  const result = schema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(
      `Environment validation failed:\n${errors}`,
    );
  }

  return result.data;
}
