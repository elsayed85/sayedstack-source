import { describe, expect, it } from 'vitest';
import type { AdminPost } from '../api/types';
import { emptyForm, fromPost, toPostIn, toReplaceIn } from './form';

describe('toPostIn', () => {
  it('turns empty optional text into null and leaves out an empty cover and series', () => {
    const body = toPostIn({ ...emptyForm('article', 'en'), title: 'T', slug: 't' });
    expect(body.cover).toBeNull();
    expect(body.series).toBeNull();
    expect(body.translation_key).toBeNull();
    expect(body.seo).toEqual({
      title: null,
      description: null,
      social_image_url: null,
      social_image_alt: null,
      canonical_url: null,
      noindex: false,
    });
  });

  it('sends only the kind-specific fields the kind allows', () => {
    const form = emptyForm('note', 'en');
    form.details = {
      external_url: 'https://x.test',
      event_name: 'Conf',
      event_date: '2026-12-01',
      slides_url: '',
      video_url: '',
    };
    expect(toPostIn(form).details).toEqual({});
    form.kind = 'link';
    expect(toPostIn(form).details).toEqual({ external_url: 'https://x.test' });
    form.kind = 'talk';
    expect(toPostIn(form).details).toEqual({
      external_url: 'https://x.test',
      event_name: 'Conf',
      event_date: '2026-12-01',
    });
  });

  it('sends the cover when it has an image', () => {
    const form = {
      ...emptyForm('article', 'en'),
      cover: { url: 'https://media.test/c.png', alt: 'A diagram', credit: '', caption: '' },
    };
    expect(toPostIn(form).cover).toEqual({
      url: 'https://media.test/c.png',
      alt: 'A diagram',
      credit: null,
      caption: null,
    });
  });

  it('sends the series with its position', () => {
    const form = { ...emptyForm('article', 'en'), series: { series_id: 's1', position: 3 } };
    expect(toPostIn(form).series).toEqual({ series_id: 's1', position: 3 });
  });
});

describe('fromPost', () => {
  it('round-trips a saved post', () => {
    const post = {
      id: 'p1',
      kind: 'talk',
      lang: 'de',
      slug: 'vortrag',
      title: 'Vortrag',
      status: 'draft',
      revision: 4,
      topic_ids: ['t1'],
      tags: ['mcp'],
      published_at: null,
      created_at: '',
      updated_at: '',
      translation_key: 'talk-1',
      description: 'D',
      body_mdx: 'B',
      cover: { url: 'u', alt: 'a', credit: null, caption: 'c' },
      seo: {
        title: 'S',
        description: null,
        social_image_url: null,
        social_image_alt: null,
        canonical_url: null,
        noindex: true,
      },
      details: {
        external_url: null,
        event_name: 'Conf',
        event_date: '2026-12-01',
        slides_url: null,
        video_url: null,
      },
      series: { series_id: 's1', position: 2 },
      reading_minutes: 1,
      author: { name: 'S', login: 's', picture: null },
      checks: [],
    } satisfies AdminPost;
    const form = fromPost(post);
    const body = toReplaceIn(form, post.revision);
    expect(body).toMatchObject({
      kind: 'talk',
      lang: 'de',
      slug: 'vortrag',
      revision: 4,
      translation_key: 'talk-1',
      topic_ids: ['t1'],
      tags: ['mcp'],
      cover: { url: 'u', alt: 'a', credit: null, caption: 'c' },
      seo: { title: 'S', noindex: true },
      details: { event_name: 'Conf', event_date: '2026-12-01' },
      series: { series_id: 's1', position: 2 },
    });
  });
});
