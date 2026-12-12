import { describe, expect, it } from 'vitest';
import { relativeTime } from './relativeTime';

const now = new Date('2026-12-06T12:00:00Z');

describe('relativeTime', () => {
  it.each([
    ['2026-12-06T11:59:40Z', 'just now'],
    ['2026-12-06T11:55:00Z', '5 minutes ago'],
    ['2026-12-06T09:00:00Z', '3 hours ago'],
    ['2026-12-05T12:00:00Z', 'yesterday'],
    ['2026-11-20T12:00:00Z', '2 weeks ago'],
  ])('%s → %s', (at, expected) => {
    expect(relativeTime(at, now)).toBe(expected);
  });
});
