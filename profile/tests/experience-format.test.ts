import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatApproxDuration,
  formatDuration,
  formatPeriod,
  monthsBetween,
} from '../src/lib/experience-format.ts';

test('months count both the first and the last month, like LinkedIn', () => {
  assert.equal(monthsBetween('2023-10', '2025-04'), 19);
  assert.equal(monthsBetween('2021-05', '2021-11'), 7);
  assert.equal(monthsBetween('2023-03', '2024-02'), 12);
  assert.equal(monthsBetween('2025-04', undefined, new Date('2026-12-05')), 21);
});

test('durations read like LinkedIn in English', () => {
  assert.equal(formatDuration(19, 'en'), '1 yr 7 mos');
  assert.equal(formatDuration(12, 'en'), '1 yr');
  assert.equal(formatDuration(7, 'en'), '7 mos');
  assert.equal(formatDuration(1, 'en'), '1 mo');
  assert.equal(formatDuration(25, 'en'), '2 yrs 1 mo');
});

test('durations are localized', () => {
  assert.equal(formatDuration(19, 'de'), '1 J. 7 Mon.');
  assert.equal(formatDuration(19, 'ar'), 'سنة و7 أشهر');
  assert.equal(formatDuration(7, 'ar-eg'), '7 أشهر');
});

test('periods show month and year, with Present for open roles', () => {
  assert.equal(formatPeriod('2025-04', undefined, 'en'), 'Apr 2025 – Present');
  assert.equal(formatPeriod('2023-10', '2025-04', 'en'), 'Oct 2023 – Apr 2025');
  assert.equal(formatPeriod('2026-01', undefined, 'de'), 'Jan. 2026 – heute');
});

test('years of experience round down', async () => {
  const { yearsSince } = await import('../src/lib/experience-format.ts');
  assert.equal(yearsSince('2020-03', new Date('2026-12-05')), 6);
  assert.equal(yearsSince('2020-03', new Date('2026-01-15')), 5);
});

test('a company span runs from its first role to its last', async () => {
  const { spanOf } = await import('../src/lib/experience-format.ts');
  assert.deepEqual(spanOf([{ start: '2026-01' }, { start: '2025-04', end: '2025-12' }]), {
    start: '2025-04',
  });
  assert.deepEqual(
    spanOf([
      { start: '2023-03', end: '2024-02' },
      { start: '2020-03', end: '2021-10' },
    ]),
    { start: '2020-03', end: '2024-02' },
  );
});

test('approximate durations round to the nearest year for short summaries', () => {
  assert.equal(formatApproxDuration(19, 'en'), '~2 yrs');
  assert.equal(formatApproxDuration(21, 'en'), '~2 yrs');
  assert.equal(formatApproxDuration(7, 'en'), '~1 yr');
  assert.equal(formatApproxDuration(15, 'en'), '~1 yr');
  assert.equal(formatApproxDuration(24, 'en'), '2 yrs');
  assert.equal(formatApproxDuration(4, 'en'), '4 mos');
  assert.equal(formatApproxDuration(19, 'de'), 'ca. 2 J.');
  assert.equal(formatApproxDuration(19, 'ar'), 'نحو سنتين');
  assert.equal(formatApproxDuration(7, 'ar-eg'), 'حوالي سنة');
  assert.equal(formatApproxDuration(40, 'ar-gulf'), 'حوالي 3 سنين');
});
