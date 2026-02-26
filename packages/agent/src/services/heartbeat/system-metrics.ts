import os from 'node:os';
import { execSync } from 'node:child_process';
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

function getDiskPercent(): number {
  try {
    const output = execSync("df -P / | tail -1 | awk '{print $5}'", {
      encoding: 'utf8',
      timeout: 5000,
    }).trim();
    const parsed = parseInt(output.replace('%', ''), 10);
    return Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 0;
  } catch {
    return 0;
  }
}

function getNetworkBytes(): number {
  try {
    const interfaces = os.networkInterfaces();
    // Sum rx+tx from /proc/net/dev on Linux, or use netstat on macOS
    if (process.platform === 'linux') {
      const output = execSync(
        "cat /proc/net/dev | tail -n +3 | awk '{rx+=$2; tx+=$10} END {print rx+tx}'",
        { encoding: 'utf8', timeout: 5000 },
      ).trim();
      const bytes = parseInt(output, 10);
      return Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
    }
    // macOS fallback: netstat
    if (process.platform === 'darwin') {
      const output = execSync(
        "netstat -ib | awk 'NR>1 && $1!~/:/ {rx+=$7; tx+=$10} END {print rx+tx}'",
        { encoding: 'utf8', timeout: 5000 },
      ).trim();
      const bytes = parseInt(output, 10);
      return Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
    }
    // Unsupported platform: return 0 (not an error)
    return 0;
  } catch {
    return 0;
  }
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
    disk_percent: getDiskPercent(),
    network_bytes: getNetworkBytes(),
    uptime_seconds: uptimeSeconds,
  };
}
