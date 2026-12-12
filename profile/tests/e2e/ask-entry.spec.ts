import { expect, test } from '@playwright/test';

test('Ask invitations fit the home, contact, experience and blog contexts', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-home-ask] a')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/#question',
  );
  await page.goto('/contact/');
  const options = page.locator('[data-contact-options]');
  await expect(options.locator('[data-channel="private"]')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/?mode=private#question',
  );
  await expect(options.locator('[data-channel="public"]')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/#question',
  );
  await expect(options.locator('[data-channel="work"]')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/work#question',
  );
  await expect(options).toContainText('No account needed');
  await page.goto('/experience/');
  await expect(page.locator('[data-experience-ask] a').first()).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/#question',
  );
  await page.goto('/blog/');
  await expect(page.locator('[data-blog-ask] a')).toHaveAttribute(
    'href',
    'https://ask.sayedstack.com/#answers',
  );
});

test('Ask choices are translated and usable without horizontal scrolling', async ({ page }) => {
  for (const prefix of ['/de', '/ar', '/ar-gulf', '/ar-eg']) {
    await page.goto(`${prefix}/contact/`);
    await expect(page.locator('[data-contact-options] a')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
  }
});
