export type UpdateStatus =
  | 'notified'
  | 'downloading'
  | 'downloaded'
  | 'download_failed'
  | 'applying'
  | 'success'
  | 'rollback'
  | 'failed';

export interface UpdateNotification {
  type: 'agent_update';
  update_id: string;
  version: string;
  download_url: string;
  checksum_sha256: string;
  timestamp: string;
}

export interface UpdateStatusReport {
  update_id: string;
  status: UpdateStatus;
  error_message?: string;
}

export interface AgentUpdate {
  id: string;
  agent_id: string;
  tenant_id: string;
  version: string;
  status: UpdateStatus;
  download_url: string;
  checksum_sha256: string;
  error_message?: string;
  created_at: string;
  updated_at: string;
}
