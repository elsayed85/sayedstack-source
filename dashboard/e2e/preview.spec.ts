import { expect, test } from '@playwright/test';
import { installBackend } from './backend';

// The preview server sends production's CSP; anything it blocks fails the test.
let blocked: string[] = [];
test.beforeEach(({ page }) => {
  blocked = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text()))
      blocked.push(message.text());
  });
});
test.afterEach(() => expect(blocked).toEqual([]));

test('the site preview sits beside the editor and follows what I write', async ({ page }) => {
  await installBackend(page, { scope: 'content:admin' });
  await page.goto('/content/posts/new');

  const title = page.getByRole('textbox', { name: 'Title' });
  await title.fill('Hello, MCP');
  const frame = page.frameLocator('iframe[title="Site preview"]');
  await expect(frame.locator('h1')).toHaveText('Hello, MCP');
  await expect(page.getByRole('textbox', { name: 'Body' })).toBeVisible();

  await title.fill('Hello, MCP servers');
  await expect(frame.locator('h1')).toHaveText('Hello, MCP servers');
});
