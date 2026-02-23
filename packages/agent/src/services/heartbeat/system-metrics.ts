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
  const rawCpuPercent = totalDelta > 0
    ? ((totalDelta - idleDelta) / totalDelta) * 100
    : 0;
  const cpuPercent = Number.isFinite(rawCpuPercent)
    ? Math.min(100, Math.max(0, Math.round(rawCpuPercent * 10) / 10))
    : 0;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const rawMemoryPercent = totalMem > 0 ? ((totalMem - freeMem) / totalMem) * 100 : 0;
  const memoryPercent = Number.isFinite(rawMemoryPercent)
    ? Math.min(100, Math.max(0, Math.round(rawMemoryPercent * 10) / 10))
    : 0;

  let uptimeSeconds = 0;
  try {
    uptimeSeconds = Math.floor(os.uptime());
  } catch {
    const processUptime = typeof process.uptime === 'function' ? process.uptime() : 0;
    uptimeSeconds = Math.floor(processUptime);
  }

  if (!Number.isFinite(uptimeSeconds) || uptimeSeconds <= 0) {
    uptimeSeconds = 1;
  }

  return {
    cpu_percent: cpuPercent,
    memory_percent: memoryPercent,
    uptime_seconds: uptimeSeconds,
  };
}
