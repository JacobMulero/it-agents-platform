import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHttpClient } from '../../api/http-client.js';

describe('http-client', () => {
  const mockGetToken = vi.fn();
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockGetToken.mockReset();
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it('should attach Authorization header with bearer token', async () => {
    mockGetToken.mockResolvedValue('my-jwt-token');
    const client = createHttpClient({ getToken: mockGetToken, baseUrl: 'http://localhost:3000' });

    await client.get('/health');

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:3000/health',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer my-jwt-token',
        }),
      }),
    );
  });

  it('should throw when getToken fails', async () => {
    mockGetToken.mockRejectedValue(new Error('auth failed'));
    const client = createHttpClient({ getToken: mockGetToken, baseUrl: 'http://localhost:3000' });

    await expect(client.get('/health')).rejects.toThrow('auth failed');
  });

  it('should throw on non-ok response', async () => {
    mockGetToken.mockResolvedValue('token');
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ error: 'not found' }), { status: 404 }),
    );
    const client = createHttpClient({ getToken: mockGetToken, baseUrl: 'http://localhost:3000' });

    await expect(client.get('/missing')).rejects.toThrow(/404/);
  });

  it('should support POST with JSON body', async () => {
    mockGetToken.mockResolvedValue('token');
    const client = createHttpClient({ getToken: mockGetToken, baseUrl: 'http://localhost:3000' });

    await client.post('/data', { key: 'value' });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:3000/data',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ key: 'value' }),
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );
  });
});
