import { expect, test } from '@playwright/test';
import { installBackend } from './backend';
test('answering a pending Ask question with the keyboard clears the waiting count', async ({ page }) => {
  const backend = await installBackend(page, { scope: 'content:admin ask:admin' });
  backend.ask.seed();
  await page.goto('/ask/inbox/questions');
  await expect(page.getByRole('tab', { name: 'Questions 6' })).toBeVisible();
  await page.getByText('Question 1', { exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Reply text' });
  await editor.fill('Keep the boundary around a single tool call.');
  await editor.press('ControlOrMeta+Enter');
  await expect(page.getByRole('tab', { name: 'Questions 5' })).toBeVisible();
  await expect(page.getByText('Question 1', { exact: true })).toHaveCount(0);
});
test('deletes an answered question without blocking the sender', async ({ page }) => {
  const backend = await installBackend(page, { scope: 'content:admin ask:admin' });
  backend.ask.seed();
  const question = backend.ask.addThread('q1', { status: 'answered', waiting: false });
  question.messages.push({
    author: 'owner',
    body: 'An existing answer.',
    created_at: question.created_at,
    edited_at: null,
  });
  await page.goto('/ask/inbox/questions/q1?status=all');
  await expect(page.getByText('An existing answer.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Decline', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Delete this question?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Question 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete question', exact: true }).click();
  await expect(page).toHaveURL(/\/q2\?/);
  await expect(page.getByText('Question 1', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Question 1', { exact: true })).toHaveCount(0);
  expect(backend.ask.calls.some((c) => c.path.endsWith('/spam'))).toBe(false);
  expect(backend.ask.calls).toContainEqual({ method: 'DELETE', path: '/ask/v1/admin/threads/q1' });
});
