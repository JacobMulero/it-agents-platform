import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createPromptTemplate,
  findPromptTemplateById,
  listPromptTemplates,
  updatePromptTemplate,
  deletePromptTemplate,
} from '../../repositories/prompt-template-repository.js';

function createMockClient() {
  return {
    query: vi.fn(),
  } as unknown as import('pg').PoolClient;
}

const BASE_TEMPLATE = {
  id: 'tpl-001',
  tenant_id: 'tenant-001',
  name: 'Restart service',
  description: 'Restart a system service',
  prompt: 'Restart {{service_name}}',
  mode: 'strict' as const,
  parameters: [{ name: 'service_name', description: 'Service', required: true }],
  timeout_seconds: 120,
  category: 'maintenance',
  is_system: false,
  created_at: '2026-02-15',
  updated_at: '2026-02-15',
};

describe('PromptTemplateRepository', () => {
  let client: ReturnType<typeof createMockClient>;

  beforeEach(() => {
    client = createMockClient();
    vi.clearAllMocks();
  });

  it('should create a template and return it', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [BASE_TEMPLATE] });

    const result = await createPromptTemplate(client, {
      tenant_id: 'tenant-001',
      name: 'Restart service',
      prompt: 'Restart {{service_name}}',
      mode: 'strict',
      parameters: [{ name: 'service_name', description: 'Service', required: true }],
    });

    expect(result).toEqual(BASE_TEMPLATE);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO prompt_templates'),
      expect.any(Array),
    );
  });

  it('should find template by id', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [BASE_TEMPLATE] });

    const result = await findPromptTemplateById(client, 'tpl-001');
    expect(result).toEqual(BASE_TEMPLATE);
  });

  it('should return null when template not found', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [] });

    const result = await findPromptTemplateById(client, 'nonexistent');
    expect(result).toBeNull();
  });

  it('should list templates with pagination', async () => {
    (client.query as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ rows: [{ total: 2 }] })
      .mockResolvedValueOnce({ rows: [BASE_TEMPLATE, { ...BASE_TEMPLATE, id: 'tpl-002' }] });

    const { rows, total } = await listPromptTemplates(client, { tenantId: 'tenant-001' });
    expect(rows).toHaveLength(2);
    expect(total).toBe(2);
  });

  it('should update template and return it', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({
      rows: [{ ...BASE_TEMPLATE, name: 'Updated' }],
    });

    const result = await updatePromptTemplate(client, 'tpl-001', { name: 'Updated' });
    expect(result?.name).toBe('Updated');
  });

  it('should delete non-system template', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rowCount: 1 });

    const result = await deletePromptTemplate(client, 'tpl-001');
    expect(result).toBe(true);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('is_system = false'),
      ['tpl-001'],
    );
  });
});
