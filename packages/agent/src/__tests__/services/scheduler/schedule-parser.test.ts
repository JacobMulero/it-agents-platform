import { describe, it, expect } from 'vitest';
import { parseSchedule } from '../../../services/scheduler/schedule-parser.js';

describe('ScheduleParser', () => {
  describe('cron schedules', () => {
    it('should parse a valid cron expression', () => {
      const result = parseSchedule({ type: 'cron', value: '0 2 * * 0' });
      expect(result).toEqual({ type: 'cron', expression: '0 2 * * 0' });
    });

    it('should reject an invalid cron expression', () => {
      expect(() => parseSchedule({ type: 'cron', value: 'invalid' })).toThrow(
        'Invalid cron expression: invalid',
      );
    });
  });

  describe('every schedules', () => {
    it('should parse "5 minutes" to 300000ms', () => {
      const result = parseSchedule({ type: 'every', value: '5 minutes' });
      expect(result).toEqual({ type: 'interval', intervalMs: 300_000 });
    });

    it('should parse "1 hour" to 3600000ms', () => {
      const result = parseSchedule({ type: 'every', value: '1 hour' });
      expect(result).toEqual({ type: 'interval', intervalMs: 3_600_000 });
    });

    it('should parse "30 seconds" to 30000ms', () => {
      const result = parseSchedule({ type: 'every', value: '30 seconds' });
      expect(result).toEqual({ type: 'interval', intervalMs: 30_000 });
    });

    it('should reject intervals below 10 seconds', () => {
      expect(() => parseSchedule({ type: 'every', value: '1 second' })).toThrow(
        'Minimum interval is 10 seconds',
      );
    });

    it('should reject invalid format', () => {
      expect(() => parseSchedule({ type: 'every', value: 'banana' })).toThrow(
        'Invalid every format',
      );
    });
  });

  describe('at schedules', () => {
    it('should parse a valid ISO 8601 date', () => {
      const result = parseSchedule({ type: 'at', value: '2026-03-01T10:00:00Z' });
      expect(result).toEqual({ type: 'once', date: new Date('2026-03-01T10:00:00Z') });
    });

    it('should reject an invalid date string', () => {
      expect(() => parseSchedule({ type: 'at', value: 'not-a-date' })).toThrow(
        'Invalid date',
      );
    });
  });
});
