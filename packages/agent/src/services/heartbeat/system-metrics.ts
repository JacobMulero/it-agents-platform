import os from 'node:os';
import type { HeartbeatMetrics } from '@it-agents/shared';

interface CpuTimes {
  idle: number;
  total: number;
}

function getCpuTimes(): CpuTimes {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;

  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }

  return { idle, total };
}

export async function getSystemMetrics(): Promise<HeartbeatMetrics> {
  // CPU: sample over 100ms to get meaningful delta
  const start = getCpuTimes();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const end = getCpuTimes();

  const idleDelta = end.idle - start.idle;
  const totalDelta = end.total - start.total;
  const cpuPercent = totalDelta > 0
    ? Math.round(((totalDelta - idleDelta) / totalDelta) * 100 * 10) / 10
    : 0;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memoryPercent = Math.round(((totalMem - freeMem) / totalMem) * 100 * 10) / 10;

  return {
    cpu_percent: cpuPercent,
    memory_percent: memoryPercent,
    uptime_seconds: Math.floor(os.uptime()),
  };
}
