import type pg from 'pg';

export interface PromptTemplateRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  prompt: string;
  mode: 'prompt' | 'strict';
  parameters: Array<{
    name: string;
    description: string;
    required: boolean;
    default_value?: string | null;
    validation?: string | null;
  }>;
  timeout_seconds: number;
  category: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreatePromptTemplateData {
  tenant_id: string;
  name: string;
  description?: string;
  prompt: string;
  mode?: 'prompt' | 'strict';
  parameters?: PromptTemplateRow['parameters'];
  timeout_seconds?: number;
  category?: string;
  is_system?: boolean;
}

export async function createPromptTemplate(
  client: pg.PoolClient,
  data: CreatePromptTemplateData,
): Promise<PromptTemplateRow> {
  const { rows } = await client.query<PromptTemplateRow>(
    `INSERT INTO prompt_templates (tenant_id, name, description, prompt, mode, parameters, timeout_seconds, category, is_system)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      data.tenant_id, data.name, data.description ?? null, data.prompt,
      data.mode ?? 'prompt', JSON.stringify(data.parameters ?? []),
      data.timeout_seconds ?? 300, data.category ?? null, data.is_system ?? false,
    ],
  );
  return rows[0];
}

export async function findPromptTemplateById(
  client: pg.PoolClient,
  templateId: string,
): Promise<PromptTemplateRow | null> {
  const { rows } = await client.query<PromptTemplateRow>(
    'SELECT * FROM prompt_templates WHERE id = $1',
    [templateId],
  );
  return rows[0] ?? null;
}

export interface ListPromptTemplatesOptions {
  tenantId: string;
  category?: string;
  mode?: string;
  limit?: number;
  offset?: number;
}

export async function listPromptTemplates(
  client: pg.PoolClient,
  options: ListPromptTemplatesOptions,
): Promise<{ rows: PromptTemplateRow[]; total: number }> {
  const { tenantId, category, mode, limit = 20, offset = 0 } = options;

  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  if (category) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (mode) {
    params.push(mode);
    conditions.push(`mode = $${params.length}`);
  }

  const where = conditions.join(' AND ');

  const countResult = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM prompt_templates WHERE ${where}`,
    params,
  );

  params.push(limit, offset);
  const dataResult = await client.query<PromptTemplateRow>(
    `SELECT * FROM prompt_templates WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return { rows: dataResult.rows, total: countResult.rows[0].total };
}

export async function updatePromptTemplate(
  client: pg.PoolClient,
  templateId: string,
  data: Partial<Pick<PromptTemplateRow, 'name' | 'description' | 'prompt' | 'mode' | 'parameters' | 'timeout_seconds' | 'category'>>,
): Promise<PromptTemplateRow | null> {
  const fields: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      fields.push(`${key} = $${idx}`);
      params.push(key === 'parameters' ? JSON.stringify(value) : value);
      idx++;
    }
  }

  if (fields.length === 0) return findPromptTemplateById(client, templateId);

  fields.push('updated_at = NOW()');
  params.push(templateId);

  const { rows } = await client.query<PromptTemplateRow>(
    `UPDATE prompt_templates SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    params,
  );
  return rows[0] ?? null;
}

export async function deletePromptTemplate(
  client: pg.PoolClient,
  templateId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    'DELETE FROM prompt_templates WHERE id = $1 AND is_system = false',
    [templateId],
  );
  return (rowCount ?? 0) > 0;
}
