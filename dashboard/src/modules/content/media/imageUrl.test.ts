import { describe, expect, it } from 'vitest';
import { displayImageUrl } from './imageUrl';

describe('displayImageUrl', () => {
  it('shows a path on the site (posts migrated from git) from the site', () => {
    expect(displayImageUrl('/images/blog/flow.png', 'https://sayedstack.com/')).toBe(
      'https://sayedstack.com/images/blog/flow.png',
    );
  });

  it('leaves uploaded media and protocol-relative URLs alone', () => {
    expect(displayImageUrl('https://media.sayedstack.com/a.png', 'https://sayedstack.com')).toBe(
      'https://media.sayedstack.com/a.png',
    );
    expect(displayImageUrl('//evil.example/a.png', 'https://sayedstack.com')).toBe('//evil.example/a.png');
  });
});
