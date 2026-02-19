import type { WsEvent } from '@it-agents/shared';

export interface WsClientEntry {
  tenantId: string;
  send: (data: string) => void;
}

export class WsHandler {
  private clients = new Map<string, WsClientEntry>();

  addClient(connectionId: string, client: WsClientEntry): void {
    this.clients.set(connectionId, client);
  }

  removeClient(connectionId: string): void {
    this.clients.delete(connectionId);
  }

  broadcast(tenantId: string, event: WsEvent): void {
    for (const client of this.clients.values()) {
      if (client.tenantId === tenantId) {
        client.send(JSON.stringify(event));
      }
    }
  }
}
