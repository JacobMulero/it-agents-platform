export interface UpdateStateData {
  status: string;
  previous_version: string;
  target_version: string;
  started_at: string;
  backup_path: string;
}

export interface UpdateStateDeps {
  writeJson: (path: string, data: unknown) => Promise<void>;
  readJson: (path: string) => Promise<UpdateStateData | null>;
  deleteFile: (path: string) => Promise<void>;
  statePath: string;
}

export class UpdateState {
  constructor(private readonly deps: UpdateStateDeps) {}

  async save(state: UpdateStateData): Promise<void> {
    await this.deps.writeJson(this.deps.statePath, state);
  }

  async load(): Promise<UpdateStateData | null> {
    return this.deps.readJson(this.deps.statePath);
  }

  async clear(): Promise<void> {
    await this.deps.deleteFile(this.deps.statePath);
  }
}
