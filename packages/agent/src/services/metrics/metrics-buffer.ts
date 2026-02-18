import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { MetricSample } from '@it-agents/shared';

interface MetricsBufferConfig {
  dir: string;
  max_hours: number;
  max_size_mb: number;
}

const BUFFER_FILE = 'metrics-buffer.json';

export class MetricsBuffer {
  private readonly filePath: string;
  private readonly config: MetricsBufferConfig;

  constructor(config: MetricsBufferConfig) {
    this.config = config;
    this.filePath = join(config.dir, BUFFER_FILE);
  }

  async add(samples: MetricSample[]): Promise<void> {
    if (samples.length === 0) return;

    let current: MetricSample[] = this.load();
    current = [...current, ...samples];

    // Enforce size limit
    const maxBytes = this.config.max_size_mb * 1024 * 1024;
    let serialized = JSON.stringify(current);
    while (serialized.length > maxBytes && current.length > 0) {
      console.warn(`[metrics-buffer] size limit exceeded (${this.config.max_size_mb}MB), discarding oldest sample`);
      current.shift(); // remove oldest
      serialized = JSON.stringify(current);
    }

    this.save(current);
  }

  async flush(): Promise<MetricSample[]> {
    const current = this.load();
    if (current.length === 0) return [];

    const cutoff = new Date(Date.now() - this.config.max_hours * 60 * 60 * 1000);
    const valid = current.filter((s) => new Date(s.timestamp) >= cutoff);

    // Sort chronologically
    valid.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    // Clear buffer
    this.save([]);

    return valid;
  }

  private load(): MetricSample[] {
    try {
      if (!existsSync(this.filePath)) return [];
      const raw = readFileSync(this.filePath, 'utf-8');
      return JSON.parse(raw) as MetricSample[];
    } catch {
      return [];
    }
  }

  private save(samples: MetricSample[]): void {
    try {
      mkdirSync(this.config.dir, { recursive: true });
      writeFileSync(this.filePath, JSON.stringify(samples), 'utf-8');
    } catch (err) {
      console.error(`[metrics-buffer] failed to write buffer: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
