import { expect, test, type Page } from '@playwright/test';
const API = 'http://127.0.0.1:4351';
const QUESTION = '0193a000-0000-7000-8000-000000000001';
const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /Content Security Policy|violates.*directive/i.test(message.text())
    )
      errors.push(message.text());
  });
});
test.afterEach(({ page }) => expect(browserErrors.get(page)).toEqual([]));

test('work links keep the complete form below the sticky header and use a vector spark', async ({
  page,
}) => {
  await auth(page);
  await page.goto('/work#question');
  await page
    .locator('#question')
    .evaluate((node) => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const tab = page.getByRole('tab', { name: 'Work with me' });
  await expect(tab).toBeInViewport();
  await expect(page.getByRole('radio', { name: 'Hiring', exact: true })).toBeInViewport();
  const header = await page.locator('.site-header').boundingBox();
  const card = await page.locator('[data-ask-card]').boundingBox();
  expect(card!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await expect(page.locator('.small-spark svg')).toHaveCount(1);
  await expect(page.locator('.small-spark')).toHaveText('');
});
async function auth(page: Page, signed = false) {
  let signedIn = signed;
  await page.route(`${API}/auth/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/auth/authorize') {
      const back = new URL(url.searchParams.get('redirect_uri')!);
      back.searchParams.set('state', url.searchParams.get('state')!);
      back.searchParams.set('iss', `${API}/auth`);
      back.searchParams.set('code', 'fixture-code');
      await route.fulfill({ status: 302, headers: { Location: back.href } });
      return;
    }
    if (url.pathname === '/auth/token') {
      const form = new URLSearchParams(req.postData() ?? '');
      if (form.get('grant_type') === 'authorization_code') {
        expect(form.get('code_verifier')?.length).toBe(43);
        signedIn = true;
      }
      await route.fulfill({
        status: signedIn ? 200 : 400,
        json: signedIn
          ? {
              access_token: 'fixture-member',
              expires_in: 600,
              scope: 'account questions:write votes:write',
            }
          : { error: 'invalid_grant' },
      });
      return;
    }
    if (url.pathname === '/auth/revoke') {
      signedIn = false;
      await route.fulfill({ status: 200 });
      return;
    }
    await route.fulfill({ status: 404 });
  });
}
test.beforeEach(async ({ request }) => {
  await request.post(`${API}/__test/reset`);
});
test('asks anonymously, shows the secret once, and sends the key only as a header', async ({
  page,
}) => {
  await auth(page);
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto('/');
  await page
    .getByLabel('Your question', { exact: true })
    .fill('How do you design a clear tool boundary?');
  await page.getByRole('button', { name: 'Send question', exact: true }).click();
  await expect(page.locator('[data-confirmation]')).toBeVisible();
  const link = await page.getByLabel('Your secret return link', { exact: true }).inputValue();
  expect(link).toMatch(/\/t#ask_rk_/);
  expect(new URL(link).search).toBe('');
  const key = new URL(link).hash.slice(1);
  const request = page.waitForRequest((r) => r.url().endsWith('/threads/by-key'));
  await page.getByRole('link', { name: 'Open thread' }).click();
  expect((await request).headers()['x-ask-key']).toBe(key);
  await expect(page.locator('[data-messages]')).toContainText(
    'How do you design a clear tool boundary?',
  );
  expect(urls.some((url) => url.includes('ask_rk_'))).toBe(false);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
});
test('a private link opens the private form directly', async ({ page }) => {
  await auth(page);
  await page.goto('/?mode=private#question');
  await expect(page.getByRole('tab', { name: 'Private conversation' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('[data-question]')).toHaveAttribute('maxlength', '4000');
  await expect(page.getByRole('button', { name: 'Start conversation', exact: true })).toBeVisible();
});

test('a private conversation supports replies and receives new messages while open', async ({
  page,
  request,
}) => {
  await page.clock.install();
  await auth(page);
  await page.goto('/');
  await page.getByRole('tab', { name: 'Private conversation' }).click();
  await page.getByLabel('Nickname').fill('Reader');
  await page
    .getByLabel('What would you like to talk about?')
    .fill('I would like to discuss a private detail.');
  await page.getByRole('button', { name: 'Start conversation', exact: true }).click();
  await page.getByRole('link', { name: 'Open thread' }).click();
  await page.getByLabel('Your reply').fill('Here is some more context.');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.locator('[data-messages]')).toContainText('Here is some more context.');
  const threads = await (await request.get(`${API}/__test/threads`)).json();
  expect(threads[0].nickname).toBe('Reader');
  expect(threads[0].kind).toBe('conversation');
  await request.post(`${API}/__test/reply`, {
    data: { id: threads[0].id, body: 'Thanks for the context. Here is my reply.' },
  });
  await page.clock.fastForward(16000);
  await expect(page.locator('[data-messages]')).toContainText('Thanks for the context.');
});
test('work messages collect purpose and optional context without losing the draft', async ({
  page,
  request,
}) => {
  await auth(page);
  await page.goto('/work');
  await page.getByLabel('Tell me about the opportunity').fill('A project to discuss together.');
  await page.getByLabel('Freelance project', { exact: true }).check();
  await page.locator('[data-work-fields] summary').click();
  await page.getByLabel('Company').fill('Fixture team');
  await page.getByLabel('A way to reach you').fill('client@example.com');
  await page.getByRole('button', { name: 'Send work message', exact: true }).click();
  await expect(page.locator('[data-confirmation]')).toBeVisible();
  const threads = await (await request.get(`${API}/__test/threads`)).json();
  expect(threads[0].work).toMatchObject({
    purpose: 'freelance',
    company: 'Fixture team',
    contact: 'client@example.com',
  });
});
test('rate limits keep the draft and allow retry', async ({ page, request }) => {
  await auth(page);
  await request.post(`${API}/__test/limit`);
  await page.goto('/');
  await page.getByLabel('Your question', { exact: true }).fill('Please keep this draft.');
  await page.getByRole('button', { name: 'Send question', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('asking limit');
  await expect(page.getByLabel('Your question', { exact: true })).toHaveValue(
    'Please keep this draft.',
  );
  await expect(page.getByRole('button', { name: 'Send question', exact: true })).toBeEnabled();
});
test('signs in with PKCE, likes an answer, and finds member threads', async ({ page }) => {
  await auth(page);
  await page.goto(`/q/${QUESTION}`);
  await page.getByRole('button', { name: /Like answer/ }).click();
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await expect(page.getByRole('link', { name: 'Account', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Like answer/ }).click();
  await expect(page.locator('[data-like]')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  const identity = page.getByRole('checkbox', { name: 'Show my GitHub name', exact: true });
  await expect(identity).toBeVisible();
  await expect(identity).not.toBeChecked();
  await expect(identity).toHaveCSS('appearance', 'none');
  const messageBox = await page.locator('[data-question]').boundingBox();
  const identityBox = await page.locator('[data-public-identity]').boundingBox();
  expect(identityBox!.y - (messageBox!.y + messageBox!.height)).toBeLessThanOrEqual(14);
  await identity.check();
  await expect(identity).toBeChecked();
  await page
    .getByLabel('Your question', { exact: true })
    .fill('A question from my signed-in account.');
  const submitted = page.waitForRequest(
    (request) => request.url() === `${API}/ask/v1/threads` && request.method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send question', exact: true }).click();
  expect((await submitted).postDataJSON().show_identity).toBe(true);
  await expect(page.locator('[data-anonymous-return]')).toBeHidden();
  await page.goto('/my');
  await expect(page.locator('[data-my-list]')).toContainText(
    'A question from my signed-in account.',
  );
});
test('a public answer renders on the server with a post link, safe markdown and share metadata', async ({
  page,
  request,
}) => {
  await auth(page);
  const response = await request.get(`/q/${QUESTION}`);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('<strong>Use an idempotency key.</strong>');
  expect(html).not.toContain('<script>alert');
  await page.goto(`/q/${QUESTION}`);
  await expect(page.getByRole('link', { name: /About a post/ })).toHaveAttribute(
    'href',
    'https://sayedstack.com/blog/p/0193a000-0000-7000-8000-000000000011',
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /social\/ask-sayed-v1.png$/,
  );
  expect(
    JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}')[
      '@type'
    ],
  ).toBe('QAPage');
  const csp = response.headers()['content-security-policy'];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain('https://api.sayedstack.com');
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
});
test('an anonymous thread can be claimed after sign-in and the key is removed from the URL', async ({
  page,
}) => {
  await auth(page);
  await page.goto('/');
  await page
    .getByLabel('Your question', { exact: true })
    .fill('A thread I want to keep in my account.');
  await page.getByRole('button', { name: 'Send question', exact: true }).click();
  await expect(page.locator('[data-confirmation]')).toBeVisible();
  await page.getByRole('link', { name: 'Open thread' }).click();
  await expect(page.locator('[data-messages]')).toContainText('A thread I want to keep');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await page.getByRole('button', { name: 'Keep this thread in my account' }).click();
  await expect(page).toHaveURL(/\/t\/[0-9a-f-]+$/);
  await expect(page.locator('[data-messages]')).toContainText('A thread I want to keep');
});
test('API outages produce a proper 503 page and feeds are generated from public answers', async ({
  request,
}) => {
  const offline = await request.get('http://localhost:4328/');
  expect(offline.status()).toBe(503);
  expect(offline.headers()['retry-after']).toBe('30');
  expect(await offline.text()).toContain('Ask will be back');
  expect((await request.get('/rss.xml')).status()).toBe(200);
  expect(await (await request.get('/sitemap.xml')).text()).toContain(`/q/${QUESTION}`);
});
