import { describe, it, expect, vi } from 'vitest';
import { createTypedReceiver } from '../../../services/service-bus/receiver.js';
import type { CommandPayload } from '@it-agents/shared';

describe('TypedReceiver', () => {
  it('should deserialize incoming message and call handler with typed payload', async () => {
    const handler = vi.fn();
    const mockSubscribe = vi.fn();
    const mockSbReceiver = { subscribe: mockSubscribe } as never;

    createTypedReceiver<CommandPayload>(mockSbReceiver, handler);

    // Verify subscribe was called
    expect(mockSubscribe).toHaveBeenCalledOnce();
    const subscribeArgs = mockSubscribe.mock.calls[0][0];

    // Simulate incoming message
    const fakeMessage = {
      body: {
        commandId: 'cmd-001',
        agentId: 'agent-001',
        type: 'shell',
        payload: { command: 'hostname' },
        issuedAt: '2026-02-15T12:00:00Z',
        expiresAt: '2026-02-15T12:05:00Z',
      },
    };

    await subscribeArgs.processMessage(fakeMessage);
    expect(handler).toHaveBeenCalledWith(fakeMessage.body);
  });

  it('should handle messages with invalid body without crashing', async () => {
    const handler = vi.fn();
    const errorHandler = vi.fn();
    const mockSubscribe = vi.fn();
    const mockSbReceiver = { subscribe: mockSubscribe } as never;

    createTypedReceiver(mockSbReceiver, handler, errorHandler);

    const subscribeArgs = mockSubscribe.mock.calls[0][0];

    // Simulate message with null body
    await subscribeArgs.processMessage({ body: null });

    // Handler should still be called (null is a valid body from SB perspective)
    expect(handler).toHaveBeenCalledWith(null);
  });

  it('should call error handler on processError', async () => {
    const handler = vi.fn();
    const errorHandler = vi.fn();
    const mockSubscribe = vi.fn();
    const mockSbReceiver = { subscribe: mockSubscribe } as never;

    createTypedReceiver(mockSbReceiver, handler, errorHandler);

    const subscribeArgs = mockSubscribe.mock.calls[0][0];
    const testError = { error: new Error('connection lost') };

    await subscribeArgs.processError(testError);
    expect(errorHandler).toHaveBeenCalledWith(testError);
  });
});
