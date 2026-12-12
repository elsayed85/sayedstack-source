import { describe, expect, it } from 'vitest';
import { livePostUrl } from './site';

describe('livePostUrl', () => {
  it('uses no prefix for English and the language prefix otherwise, with a trailing slash', () => {
    expect(livePostUrl('https://sayedstack.com', 'en', 'mcp-intro')).toBe(
      'https://sayedstack.com/blog/mcp-intro/',
    );
    expect(livePostUrl('https://sayedstack.com', 'de', 'x')).toBe('https://sayedstack.com/de/blog/x/');
    expect(livePostUrl('https://sayedstack.com', 'ar', 'x')).toBe('https://sayedstack.com/ar/blog/x/');
  });
});
