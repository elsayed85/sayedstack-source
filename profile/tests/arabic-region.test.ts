import assert from 'node:assert/strict';
import test from 'node:test';
import {
  egyptianPagePath,
  gulfPagePath,
  preferredArabicVariant,
  prefersEgyptianArabic,
  prefersGulfArabic,
} from '../src/lib/arabic-region.ts';

test('Gulf browser region or time zone selects the Gulf site voice', () => {
  assert.equal(prefersGulfArabic('ar-SA', 'Europe/Berlin'), true);
  assert.equal(prefersGulfArabic('en-US', 'Asia/Dubai'), true);
  assert.equal(prefersGulfArabic('ar-EG', 'Africa/Cairo'), false);
  assert.equal(prefersGulfArabic('ar', 'Europe/Berlin'), false);
});

test('Egypt browser region or time zone selects Egyptian Arabic', () => {
  assert.equal(prefersEgyptianArabic('ar-EG', 'Europe/Berlin'), true);
  assert.equal(prefersEgyptianArabic('en-US', 'Africa/Cairo'), true);
  assert.equal(prefersEgyptianArabic('ar', 'Europe/Berlin'), false);
});

test('a manual Arabic choice overrides region detection', () => {
  assert.equal(preferredArabicVariant('ar-SA', 'Asia/Riyadh', 'standard'), 'standard');
  assert.equal(preferredArabicVariant('en-US', 'Europe/Berlin', 'gulf'), 'gulf');
  assert.equal(preferredArabicVariant('ar-SA', 'Asia/Riyadh', 'egyptian'), 'egyptian');
  assert.equal(preferredArabicVariant('ar-SA', 'Asia/Riyadh', null), 'gulf');
  assert.equal(preferredArabicVariant('ar-EG', 'Africa/Cairo', null), 'egyptian');
  assert.equal(preferredArabicVariant('ar', 'Europe/Berlin', null), 'standard');
});

test('only Arabic site pages have regional counterparts', () => {
  assert.equal(gulfPagePath('/ar/'), '/ar-gulf/');
  assert.equal(gulfPagePath('/ar'), '/ar-gulf/');
  assert.equal(gulfPagePath('/ar/experience/'), '/ar-gulf/experience/');
  assert.equal(egyptianPagePath('/ar/'), '/ar-eg/');
  assert.equal(egyptianPagePath('/ar/experience/'), '/ar-eg/experience/');
  assert.equal(gulfPagePath('/ar/blog/article/'), undefined);
  assert.equal(egyptianPagePath('/ar/blog/article/'), undefined);
  assert.equal(gulfPagePath('/de/experience/'), undefined);
});
