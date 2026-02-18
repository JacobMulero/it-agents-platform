import { describe, it, expect } from 'vitest';
import { FlappingDetector } from '../../../services/alerts/flapping-detector.js';

describe('FlappingDetector', () => {
  it('should not detect flapping with fewer than 3 transitions', () => {
    const detector = new FlappingDetector({ maxTransitions: 3, windowMs: 30 * 60 * 1000 });

    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');

    expect(detector.isFlapping('alert-1')).toBe(false);
  });

  it('should detect flapping after 4+ transitions in 30 min', () => {
    const detector = new FlappingDetector({ maxTransitions: 3, windowMs: 30 * 60 * 1000 });

    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');

    expect(detector.isFlapping('alert-1')).toBe(true);
  });

  it('should not detect flapping for different alert ids', () => {
    const detector = new FlappingDetector({ maxTransitions: 3, windowMs: 30 * 60 * 1000 });

    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');

    expect(detector.isFlapping('alert-2')).toBe(false);
  });

  it('should not detect flapping when transitions are outside window', () => {
    const detector = new FlappingDetector({ maxTransitions: 3, windowMs: 1 }); // 1ms window

    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');
    detector.recordTransition('alert-1');

    // All transitions are effectively at the same time (1ms window expired)
    // Wait a bit so window expires
    const start = Date.now();
    while (Date.now() - start < 5) { /* busy wait */ }

    expect(detector.isFlapping('alert-1')).toBe(false);
  });
});
