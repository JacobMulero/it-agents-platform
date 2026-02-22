export type DependencyDiscoveryMethod = 'auto' | 'manual';
export type DependencyChangeType = 'added' | 'removed' | 'restored';

export interface ServiceDependencyInput {
  target_agent_id: string;
  service_name: string;
  port?: number | null;
  discovery_method?: DependencyDiscoveryMethod;
}

export interface ServiceDependencyIngestionPayload {
  tenant_id: string;
  source_agent_id: string;
  collected_at: string;
  dependencies: ServiceDependencyInput[];
}

export interface ServiceDependencyChange {
  change_type: DependencyChangeType;
  source_agent_id: string;
  target_agent_id: string;
  service_name: string;
  port: number;
  discovery_method: DependencyDiscoveryMethod;
}

export interface ServiceDependencyEdge {
  id: string;
  tenant_id: string;
  source_agent_id: string;
  target_agent_id: string;
  service_name: string;
  port: number;
  discovery_method: DependencyDiscoveryMethod;
  last_seen: string;
  active: boolean;
  created_at: string;
  updated_at: string;
  removed_at: string | null;
}

export interface ServiceDependencyNode {
  agent_id: string;
  name: string | null;
  status: string | null;
}

export interface ServiceDependencyGraph {
  nodes: ServiceDependencyNode[];
  edges: ServiceDependencyEdge[];
}
