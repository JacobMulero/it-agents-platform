import { describe, it, expect, vi } from 'vitest';
import { createTypedSender } from '../../../services/service-bus/sender.js';
import type { HeartbeatPayload } from '@it-agents/shared';

describe('TypedSender', () => {
  it('should serialize payload to JSON and send via ServiceBusSender', async () => {
    const mockSend = vi.fn().mockResolvedValue(undefined);
    const mockSbSender = { sendMessages: mockSend } as never;

    const sender = createTypedSender<HeartbeatPayload>(mockSbSender);

    const payload: HeartbeatPayload = {
      agentId: '550e8400-e29b-41d4-a716-446655440000',
      timestamp: '2026-02-15T12:00:00Z',
      status: 'online',
      metrics: {
        cpuPercent: 45,
        memoryPercent: 62,
        diskPercent: 80,
      },
    };

    await sender.send(payload);

    expect(mockSend).toHaveBeenCalledOnce();
    const sentMessage = mockSend.mock.calls[0][0];
    expect(sentMessage.body).toEqual(payload);
  });

  it('should propagate errors from underlying sender', async () => {
    const mockSend = vi.fn().mockRejectedValue(new Error('send failed'));
    const mockSbSender = { sendMessages: mockSend } as never;

    const sender = createTypedSender(mockSbSender);

    await expect(sender.send({ test: true })).rejects.toThrow('send failed');
  });
});
