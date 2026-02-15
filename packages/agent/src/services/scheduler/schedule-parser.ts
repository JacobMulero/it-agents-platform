import cron from 'node-cron';
import type { TaskSchedule } from '@it-agents/shared';

export type ParsedSchedule =
  | { type: 'cron'; expression: string }
  | { type: 'interval'; intervalMs: number }
  | { type: 'once'; date: Date };

const MIN_INTERVAL_MS = 10_000;

const TIME_UNITS: Record<string, number> = {
  second: 1_000,
  seconds: 1_000,
  minute: 60_000,
  minutes: 60_000,
  hour: 3_600_000,
  hours: 3_600_000,
};

export function parseSchedule(schedule: TaskSchedule): ParsedSchedule {
  switch (schedule.type) {
    case 'cron': {
      if (!cron.validate(schedule.value)) {
        throw new Error(`Invalid cron expression: ${schedule.value}`);
      }
      return { type: 'cron', expression: schedule.value };
    }
    case 'every': {
      const match = schedule.value.match(/^(\d+)\s+(seconds?|minutes?|hours?)$/);
      if (!match) {
        throw new Error(`Invalid every format: ${schedule.value}. Expected "N unit" (e.g. "5 minutes")`);
      }
      const amount = parseInt(match[1], 10);
      const unit = match[2];
      const intervalMs = amount * TIME_UNITS[unit];
      if (intervalMs < MIN_INTERVAL_MS) {
        throw new Error(`Minimum interval is 10 seconds, got ${intervalMs}ms`);
      }
      return { type: 'interval', intervalMs };
    }
    case 'at': {
      const date = new Date(schedule.value);
      if (isNaN(date.getTime())) {
        throw new Error(`Invalid date: ${schedule.value}`);
      }
      return { type: 'once', date };
    }
  }
}
