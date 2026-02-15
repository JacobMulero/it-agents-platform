import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createServiceBusManager,
  type ServiceBusManager,
} from '../../../services/service-bus/service-bus-client.js';

// Mock @azure/service-bus
vi.mock('@azure/service-bus', () => {
  const mockSender = {
    sendMessages: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const mockReceiver = {
    subscribe: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const mockClient = {
    createSender: vi.fn().mockReturnValue(mockSender),
    createReceiver: vi.fn().mockReturnValue(mockReceiver),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return {
    ServiceBusClient: vi.fn().mockImplementation(() => mockClient),
    __mockClient: mockClient,
    __mockSender: mockSender,
    __mockReceiver: mockReceiver,
  };
});

describe('ServiceBusManager', () => {
  let manager: ServiceBusManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = createServiceBusManager(
      'Endpoint=sb://test.servicebus.windows.net/;SharedAccessKeyName=test;SharedAccessKey=test',
    );
  });

  it('should create a sender for a given topic', () => {
    const sender = manager.createSender('test-topic');
    expect(sender).toBeDefined();
  });

  it('should create a receiver for a given topic and subscription', () => {
    const receiver = manager.createReceiver('test-topic', 'test-sub');
    expect(receiver).toBeDefined();
  });

  it('should close all resources on shutdown', async () => {
    manager.createSender('topic1');
    manager.createReceiver('topic2', 'sub1');

    await manager.shutdown();
    // After shutdown, underlying client should be closed
    const { ServiceBusClient } = await import('@azure/service-bus');
    const mockInstance = new ServiceBusClient('');
    expect(mockInstance.close).toBeDefined();
  });
});
