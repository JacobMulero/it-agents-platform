import os from 'node:os';
import { execSync } from 'node:child_process';

export interface HardwareInfo {
  hostname: string;
  platform: string;
  arch: string;
  hardwareId: string | null;
  fallbackId: string | null;
  macAddress: string | null;
}

function getHardwareId(): string | null {
  const platform = os.platform();

  try {
    if (platform === 'linux') {
      // Try /etc/machine-id first (no root required)
      try {
        const machineId = execSync('cat /etc/machine-id', {
          encoding: 'utf-8',
          timeout: 5000,
        }).trim();
        if (machineId) return machineId;
      } catch {
        // fallthrough
      }

      // Try /sys/class/dmi/id/product_uuid (may require root)
      try {
        const uuid = execSync('cat /sys/class/dmi/id/product_uuid', {
          encoding: 'utf-8',
          timeout: 5000,
        }).trim();
        if (uuid) return uuid;
      } catch {
        // fallthrough
      }
    } else if (platform === 'darwin') {
      const output = execSync(
        "ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID | awk '{print $3}'",
        { encoding: 'utf-8', timeout: 5000 },
      ).trim().replace(/"/g, '');
      if (output) return output;
    } else if (platform === 'win32') {
      const output = execSync('wmic csproduct get UUID', {
        encoding: 'utf-8',
        timeout: 5000,
      }).trim();
      const lines = output.split('\n').filter((l) => l.trim() && l.trim() !== 'UUID');
      if (lines[0]) return lines[0].trim();
    }
  } catch {
    // Hardware ID not available
  }

  return null;
}

export function getMacAddress(): string | null {
  const interfaces = os.networkInterfaces();

  for (const iface of Object.values(interfaces)) {
    if (!iface) continue;
    for (const entry of iface) {
      if (!entry.internal && entry.mac && entry.mac !== '00:00:00:00:00:00') {
        return entry.mac;
      }
    }
  }

  return null;
}

export async function getHardwareInfo(): Promise<HardwareInfo> {
  const hostname = os.hostname();
  const platform = os.platform();
  const arch = os.arch();
  const hardwareId = getHardwareId();
  const macAddress = getMacAddress();

  const fallbackId =
    hardwareId === null
      ? `${hostname}-${macAddress ?? 'no-mac'}-${platform}-${arch}`
      : null;

  return {
    hostname,
    platform,
    arch,
    hardwareId,
    fallbackId,
    macAddress,
  };
}
