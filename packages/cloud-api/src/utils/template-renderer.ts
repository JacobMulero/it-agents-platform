export interface TemplateParameter {
  name: string;
  description: string;
  required: boolean;
  default_value?: string | null;
  validation?: string | null;
}

const PLACEHOLDER_REGEX = /\{\{([^{}]+)\}\}/g;
const VALID_NAME_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const NESTED_PLACEHOLDER_REGEX = /\{\{\{\{/;

export function validatePlaceholders(prompt: string, params: TemplateParameter[]): void {
  // Check for nested placeholders
  if (NESTED_PLACEHOLDER_REGEX.test(prompt)) {
    throw new Error('Invalid placeholder format: nested placeholders are not allowed');
  }

  const paramNames = new Set(params.map((p) => p.name));
  const matches = [...prompt.matchAll(PLACEHOLDER_REGEX)];

  for (const match of matches) {
    const name = match[1].trim();

    // Validate placeholder name format
    if (!VALID_NAME_REGEX.test(name)) {
      throw new Error(`Invalid placeholder name: ${name}. Must match [a-zA-Z_][a-zA-Z0-9_]*`);
    }

    // Check parameter definition exists
    if (!paramNames.has(name)) {
      throw new Error(`Placeholder {{${name}}} has no parameter definition`);
    }
  }
}

export function renderTemplate(
  prompt: string,
  params: TemplateParameter[],
  values: Record<string, string>,
): string {
  const paramMap = new Map(params.map((p) => [p.name, p]));

  // Collect all replacements first (no re-rendering)
  const replacements = new Map<string, string>();

  for (const [name, param] of paramMap) {
    const value = values[name] ?? param.default_value ?? undefined;

    if (value === undefined || value === null) {
      if (param.required) {
        throw new Error(`Parameter '${name}' is required but not provided`);
      }
      continue;
    }

    // Validate against regex if defined
    if (param.validation) {
      const regex = new RegExp(param.validation);
      if (!regex.test(value)) {
        throw new Error(`Parameter '${name}' failed validation: value does not match pattern ${param.validation}`);
      }
    }

    replacements.set(name, value);
  }

  // Replace all placeholders in a single pass (prevents re-rendering)
  return prompt.replace(PLACEHOLDER_REGEX, (fullMatch, name: string) => {
    const trimmed = name.trim();
    const replacement = replacements.get(trimmed);
    return replacement !== undefined ? replacement : fullMatch;
  });
}
