import { expect, test } from '@playwright/test';

test('homepage and primary navigation load without browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();

  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 900) {
    await page.locator('.desktop-nav a[href^="/experience"]').click();
    await expect(page).toHaveURL(/\/experience\/$/);
    await expect(page.locator('h1')).toBeVisible();
  }

  expect(errors).toEqual([]);
});

test('search opens and receives focus', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-search-open]').click();
  await expect(page.locator('[data-search-dialog]')).toHaveJSProperty('open', true);
  await expect(page.locator('[data-search-input]')).toBeFocused();
});

test('theme choice persists', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) {
    await page.locator('[data-menu-toggle]').click();
    await page.locator('[data-mobile-menu] [data-theme-choice="dark"]').click();
  } else {
    await page.locator('[data-site-preferences] > summary').click();
    await page.locator('[data-site-preferences] [data-theme-choice="dark"]').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('portfolio-color-theme')))
    .toBe('dark');
});

test('first visit defaults to the light appearance', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'light');
});

test('localized route has the correct document language', async ({ page }) => {
  await page.goto('/de/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('mobile menu opens accessibly', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile-only behavior');
  await page.goto('/');
  const toggle = page.locator('[data-menu-toggle]');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-mobile-menu]')).toBeVisible();
});
