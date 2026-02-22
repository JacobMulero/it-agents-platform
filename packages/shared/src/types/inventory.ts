export type InventoryServiceState = 'running' | 'stopped' | 'unknown';
export type InventoryPortProtocol = 'tcp' | 'udp';

export interface InventoryPackage {
  name: string;
  version: string;
  source?: string;
}

export interface InventoryService {
  name: string;
  state: InventoryServiceState;
  enabled: boolean;
}

export interface InventoryPort {
  protocol: InventoryPortProtocol;
  port: number;
  process?: string;
}

export interface InventoryUser {
  username: string;
  last_login?: string | null;
}

export interface InventoryCertificate {
  subject: string;
  expires_at: string;
  issuer?: string;
  fingerprint?: string;
}

export interface InventorySnapshotData {
  packages: InventoryPackage[];
  services: InventoryService[];
  ports: InventoryPort[];
  users: InventoryUser[];
  certificates: InventoryCertificate[];
}

export interface InventorySnapshotPayload {
  tenant_id: string;
  agent_id: string;
  collected_at: string;
  snapshot: InventorySnapshotData;
  snapshot_hash?: string;
}

export type InventoryChangeType = 'added' | 'removed' | 'updated' | 'changed' | 'opened' | 'closed';
export type InventoryItemType = 'package' | 'service' | 'port' | 'user' | 'certificate';

export interface InventoryChange {
  id: string;
  tenant_id: string;
  agent_id: string;
  snapshot_id: string;
  change_type: InventoryChangeType;
  item_type: InventoryItemType;
  item_name: string;
  old_value?: Record<string, unknown> | null;
  new_value?: Record<string, unknown> | null;
  detected_at: string;
}
