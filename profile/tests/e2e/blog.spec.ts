import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_API, OFFLINE_SITE } from './servers';

test('answered questions render in post HTML across translations with more behind a disclosure', async ({
  request,
  page,
}) => {
  const response = await request.get('/de/blog/agenten-grenzen/');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('Fixture answer 1');
  await page.goto('/de/blog/agenten-grenzen/');
  const section = page.locator('[data-post-questions]');
  await expect(section.locator('article')).toHaveCount(20);
  await expect(section.locator('details article')).toHaveCount(15);
  await expect(section.locator('article').first().locator('strong')).toContainText(
    'Fixture answer 1',
  );
  expect(await section.locator('script, img').count()).toBe(0);
});

test('stable post links redirect temporarily and missing posts explain what happened', async ({
  request,
}) => {
  const response = await request.get('/blog/p/0193a000-0000-7000-8000-000000000001', {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
  expect(response.headers().location).toBe('/blog/agent-boundaries/');
  const gone = await request.get('/blog/p/0193a000-0000-7000-8000-ffffffffffff');
  expect(gone.status()).toBe(404);
  expect(await gone.text()).toContain('no longer published');
});

const collectErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
};

test('a post renders its components, contents and series navigation', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/blog/agent-boundaries/');
  await expect(page.locator('h1')).toHaveText('Fixture: tool boundaries for agents');
  await expect(page.locator('.article-body .expressive-code').first()).toBeVisible();
  await expect(page.locator('.article-body h2').first()).toHaveAttribute('id', /.+/);
  await expect(page.locator('.series-nav a[rel="next"]')).toHaveAttribute(
    'href',
    '/blog/evaluating-agents/',
  );
  await expect(page.locator('link[rel="alternate"][hreflang="de"]')).toHaveAttribute(
    'href',
    /\/de\/blog\/agenten-grenzen\/$/,
  );
  expect(errors).toEqual([]);
});

test('the inline question box creates a thread on Ask and keeps the return key in the fragment', async ({
  page,
}) => {
  let submitted: Record<string, unknown> | undefined;
  await page.route('https://api.sayedstack.com/ask/v1/threads', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ thread: { id: 'thread-1' }, return_key: 'ask_rk_secret' }),
    });
  });

  await page.goto('/blog/agent-boundaries/');
  await page.locator('[data-ask-post-form] textarea').fill('Where should the retry boundary live?');
  await page.locator('[data-ask-submit]').click();

  await expect(page.locator('[data-ask-success]')).toBeVisible();
  await expect(page.locator('[data-ask-return-link]')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/t#ask_rk_secret',
  );
  expect(submitted).toMatchObject({
    kind: 'question',
    body: 'Where should the retry boundary live?',
    post_id: '0193a000-0000-7000-8000-000000000001',
    website: '',
  });
});

test('the inline question box explains Ask rate limits', async ({ page }) => {
  await page.route('https://api.sayedstack.com/ask/v1/threads', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/problem+json',
      body: JSON.stringify({ type: 'https://api.sayedstack.com/problems/rate-limit' }),
    }),
  );
  await page.goto('/blog/agent-boundaries/');
  await page.locator('[data-ask-post-form] textarea').fill('Can I ask another question?');
  await page.locator('[data-ask-submit]').click();
  await expect(page.locator('[data-ask-error]')).toContainText('too many questions');
  await expect(page.locator('[data-ask-submit]')).toBeEnabled();
});

test('private questions use conversations and the return link stays usable when clipboard access fails', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Clipboard unavailable');
        },
      },
    });
  });
  await page.route('https://api.sayedstack.com/ask/v1/threads', async (route) => {
    expect(route.request().postDataJSON().kind).toBe('conversation');
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ thread: { id: 'thread-private' }, return_key: 'ask_rk_private' }),
    });
  });
  await page.goto('/blog/agent-boundaries/');
  await page.locator('input[value="private"]').check();
  await page
    .locator('[data-ask-post-form] textarea')
    .fill('I would like to discuss this privately.');
  await page.locator('[data-ask-submit]').click();
  await page.locator('[data-ask-copy]').click();
  await expect(page.locator('[data-ask-return-value]')).toBeFocused();
  await expect(page.locator('[data-ask-return-value]')).toHaveValue(
    'https://ask.sayedstack.com/t#ask_rk_private',
  );
});

test('kind listings work in every locale', async ({ page }) => {
  for (const prefix of ['', '/de', '/ar', '/ar-gulf', '/ar-eg']) {
    const response = await page.goto(`${prefix}/blog/notes/`);
    expect(response?.status(), prefix).toBe(200);
    await expect(page.locator('a[href$="/blog/structured-outputs-note/"]')).toBeVisible();
  }
});

test('topic and series pages list their posts', async ({ page }) => {
  await page.goto('/de/blog/topics/ai-agents/');
  await expect(page.locator('h1')).toContainText('KI-Agenten');
  await expect(page.locator('.blog-card').first()).toBeVisible();

  await page.goto('/blog/series/agents-in-production/');
  await expect(page.locator('.series-parts li')).toHaveCount(2);
  await expect(page.locator('.series-parts li').first()).toContainText('tool boundaries');
});

test('German readers get English posts that have no German version', async ({ page }) => {
  await page.goto('/de/blog/');
  await expect(page.locator('.post-language-badge').first()).toHaveText('Auf Englisch');

  await page.goto('/de/blog/evaluating-agents/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('h1')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.fallback-notice')).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/blog\/evaluating-agents\/$/,
  );

  const response = await page.goto('/de/blog/agent-boundaries/');
  expect(response?.url()).toMatch(/\/de\/blog\/agenten-grenzen\/$/);
});

test('publishing, editing and deleting show on the next load', async ({ page, request }, info) => {
  const slug = `e2e-${info.project.name}-${Date.now()}`;
  const id = `0193a000-0000-7000-8000-${String(Date.now()).slice(-12).padStart(12, '0')}`;
  const post = {
    id,
    kind: 'note',
    lang: 'en',
    slug,
    title: `Published ${slug}`,
    description: 'Published by the end-to-end test.',
    body: '## First\n\nThe first version.',
    topics: [],
    readingMinutes: 1,
    publishedAt: new Date().toISOString(),
  };
  expect((await request.post(`${FIXTURE_API}/__fixture/posts`, { data: post })).status()).toBe(201);
  try {
    await page.goto('/blog/notes/');
    await expect(page.locator(`a[href="/blog/${slug}/"]`)).toBeVisible();
    await page.goto(`/blog/${slug}/`);
    await expect(page.locator('.article-body')).toContainText('The first version.');

    await request.patch(`${FIXTURE_API}/__fixture/posts/${id}`, {
      data: { title: `Edited ${slug}`, body: '## Second\n\nThe edited version.' },
    });
    await page.goto(`/blog/${slug}/`);
    await expect(page.locator('h1')).toHaveText(`Edited ${slug}`);
    await expect(page.locator('.article-body')).toContainText('The edited version.');
  } finally {
    await request.delete(`${FIXTURE_API}/__fixture/posts/${id}`);
  }
  const gone = await page.goto(`/blog/${slug}/`);
  expect(gone?.status()).toBe(404);
});

test('post search finds request-rendered posts', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-search-open]').click();
  await page.locator('[data-search-input]').fill('jitter');
  await expect(
    page.locator('[data-search-results] a[href$="/blog/retry-with-jitter/"]'),
  ).toBeVisible();
});

test('when Content is down, blog pages answer 503 and the rest still works', async ({
  request,
}) => {
  const blog = await request.get(`${OFFLINE_SITE}/blog/`);
  expect(blog.status()).toBe(503);
  expect(blog.headers()['retry-after']).toBe('30');
  expect(await blog.text()).toContain('The blog is back in a moment.');
  expect((await request.get(`${OFFLINE_SITE}/blog/agent-boundaries/`)).status()).toBe(503);
  expect((await request.get(`${OFFLINE_SITE}/`)).status()).toBe(200);
  expect((await request.get(`${OFFLINE_SITE}/experience/`)).status()).toBe(200);
});

test('the privacy notice exists in every locale and is linked from the footer', async ({
  page,
}) => {
  for (const prefix of ['', '/de', '/ar', '/ar-gulf', '/ar-eg']) {
    const response = await page.goto(`${prefix}/privacy/`);
    expect(response?.status(), prefix).toBe(200);
  }
  await page.goto('/');
  await expect(page.locator('.site-footer a[href="/privacy/"]')).toBeVisible();
});
