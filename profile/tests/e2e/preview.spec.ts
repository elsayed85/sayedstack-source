import { expect, test } from '@playwright/test';
import { FIXTURE_API, SITE } from './servers';

const DASHBOARD = 'https://dashboard.sayedstack.com/';

const draft = (title: string, paragraphs = 3) => ({
  id: '0193a000-0000-7000-8000-00000000beef',
  kind: 'article',
  lang: 'en',
  slug: 'draft',
  title,
  description: 'A draft.',
  body: Array.from({ length: paragraphs }, (_, i) => `## Part ${i}\n\n${'Text. '.repeat(80)}`).join(
    '\n\n',
  ),
  topics: [],
  readingMinutes: 1,
  publishedAt: '2026-12-06T12:00:00Z',
});

async function seed(
  request: import('@playwright/test').APIRequestContext,
  id: string,
  title: string,
) {
  const res = await request.post(`${FIXTURE_API}/__fixture/previews/${id}`, {
    data: draft(title, 30),
  });
  expect(res.status()).toBe(201);
}

test('a draft preview renders as a post, never indexed or cached', async ({ page }) => {
  const response = await page.goto('/preview/fixture-preview-00000000000000000000000000');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['cache-control']).toBe('no-store');
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  expect(response?.headers()['x-frame-options']).toBeUndefined();
  expect(response?.headers()['content-security-policy']).toContain(
    'frame-ancestors https://dashboard.sayedstack.com',
  );
  await expect(page.locator('h1')).toHaveText('Fixture draft: tool boundaries, rewritten');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('.article-body .expressive-code').first()).toBeVisible();
  await expect(page.locator('[data-ask-post-form]')).toHaveCount(0);
});

test('an unknown preview is the 404 page', async ({ page }) => {
  const response = await page.goto('/preview/no-such-preview-000000000000000000000000');
  expect(response?.status()).toBe(404);
});

test('the dashboard frames a preview, which reloads in place when told the draft changed', async ({
  page,
  request,
}, info) => {
  const id = `e2e-preview-${info.project.name}-${Date.now()}`.padEnd(43, '0');
  await seed(request, id, 'First title');
  // Both origins as in production: Chrome won't let a public page frame 127.0.0.1, so the real site address
  // is answered by the local server.
  await page.route('https://sayedstack.com/**', async (route) => {
    const url = route.request().url().replace('https://sayedstack.com', SITE);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route(DASHBOARD, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe id="preview" src="https://sayedstack.com/preview/${id}" style="width:800px;height:600px"></iframe>`,
    }),
  );
  await page.goto(DASHBOARD);
  const frame = page.frameLocator('#preview');
  await expect(frame.locator('h1')).toHaveText('First title');
  const preview = page.frames().find((f) => f.url().includes('/preview/'))!;
  await preview.evaluate(() => window.scrollTo(0, 1500));

  await seed(request, id, 'Second title');
  await page.evaluate(() => {
    const iframe = document.querySelector<HTMLIFrameElement>('#preview')!;
    iframe.contentWindow!.postMessage({ type: 'sayedstack:preview-refresh' }, '*');
  });

  await expect(frame.locator('h1')).toHaveText('Second title');
  const reloaded = page.frames().find((f) => f.url().includes('/preview/'))!;
  await expect.poll(() => reloaded.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
});

test('other pages still refuse to be framed', async ({ page }) => {
  const response = await page.goto('/blog/');
  expect(response?.headers()['x-frame-options']).toBe('DENY');
});

test('no other site may frame a preview', async ({ page }) => {
  await page.route('https://sayedstack.com/**', async (route) => {
    const url = route.request().url().replace('https://sayedstack.com', SITE);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('https://elsewhere.example/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe id="preview" src="https://sayedstack.com/preview/fixture-preview-00000000000000000000000000"></iframe>',
    }),
  );
  await page.goto('https://elsewhere.example/');
  await page.waitForTimeout(500);
  await expect(page.frameLocator('#preview').locator('h1')).toHaveCount(0);
});

test('links in a framed preview open in a new tab, so the preview stays put', async ({ page }) => {
  await page.route('https://sayedstack.com/**', async (route) => {
    const url = route.request().url().replace('https://sayedstack.com', SITE);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route(DASHBOARD, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe id="preview" src="https://sayedstack.com/preview/fixture-preview-00000000000000000000000000" style="width:1200px;height:800px"></iframe>',
    }),
  );
  await page.goto(DASHBOARD);
  const frame = page.frameLocator('#preview');
  await expect(frame.locator('h1')).toBeVisible();

  const opened = page.context().waitForEvent('page');
  await frame.locator('.series-nav a[rel="next"]').click();

  expect((await opened).url()).toContain('/blog/evaluating-agents/');
  await expect(frame.locator('h1')).toHaveText('Fixture draft: tool boundaries, rewritten');
  await expect(frame.locator('.article-toc a').first()).not.toHaveAttribute('target', '_blank');
});
