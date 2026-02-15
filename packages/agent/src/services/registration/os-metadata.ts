import os from 'node:os';

export interface OsMetadata {
  platform: string;
  arch: string;
  release: string;
  hostname: string;
  cpus: number;
  totalMemory: number;
}

export function collectOsMetadata(): OsMetadata {
  return {
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    hostname: os.hostname(),
    cpus: os.cpus().length,
    totalMemory: os.totalmem(),
  };
}
