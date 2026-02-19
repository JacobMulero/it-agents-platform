import type { PolicyConfig } from './policy-evaluator.js';

const DEFAULT_POLICY: PolicyConfig = {
  mode: 'critical-only',
  default_timeout_minutes: 60,
};

interface FsDeps {
  readFile: (path: string, encoding: string) => Promise<string>;
  writeFile: (path: string, data: string) => Promise<void>;
}

interface CacheOptions {
  fs: FsDeps;
  filePath: string;
}

export class ApprovalPolicyCache {
  private policy: PolicyConfig = { ...DEFAULT_POLICY };
  private readonly fs: FsDeps;
  private readonly filePath: string;

  constructor(opts: CacheOptions) {
    this.fs = opts.fs;
    this.filePath = opts.filePath;
  }

  get(): PolicyConfig {
    return this.policy;
  }

  set(policy: PolicyConfig): void {
    this.policy = policy;
  }

  async persist(): Promise<void> {
    await this.fs.writeFile(this.filePath, JSON.stringify(this.policy, null, 2));
  }

  async loadFromDisk(): Promise<void> {
    try {
      const data = await this.fs.readFile(this.filePath, 'utf-8');
      this.policy = JSON.parse(data) as PolicyConfig;
    } catch {
      // Keep default policy if file doesn't exist
    }
  }
}
