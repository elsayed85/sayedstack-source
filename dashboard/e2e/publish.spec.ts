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

test('signs in, writes a first post with a block and a new topic, and publishes it', async ({ page }) => {
  const { content } = await installBackend(page, { scope: 'content:admin' });

  await page.goto('/');
  await expect(page.getByText('No posts yet')).toBeVisible();
  await page.getByRole('link', { name: 'Write your first post' }).click();

  await page.getByRole('textbox', { name: 'Title' }).fill('Hello, MCP');
  await page.getByRole('textbox', { name: 'Description' }).fill('What an MCP server does, in one page.');
  await page.getByRole('button', { name: /Insert block/ }).click();
  await page.getByRole('textbox', { name: 'Search blocks' }).fill('callout');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Body' })).toContainText('<Callout');

  await page.getByRole('textbox', { name: 'Topics' }).fill('MCP');
  await page.getByRole('option', { name: /Create topic “MCP”/ }).click();
  await expect(page).toHaveURL(/\/content\/posts\/0190/);
  await expect(page.getByText(/^Saved/)).toBeVisible();

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('link', { name: /View live/ }).first()).toHaveAttribute(
    'href',
    'http://site.test/blog/hello-mcp/',
  );
  expect([...content.posts.values()][0]).toMatchObject({ status: 'published', slug: 'hello-mcp' });
});

test('an account without the admin scope is told it can’t use the dashboard', async ({ page }) => {
  await installBackend(page, { scope: '' });
  await page.goto('/');
  await expect(page.getByText("This account can't use the dashboard")).toBeVisible();
});
