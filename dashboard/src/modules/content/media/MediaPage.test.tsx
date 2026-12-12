import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useFakeContent } from '#test/msw/content';
import { renderApp } from '#test/render';
import { contentModule } from '..';

const open = () => renderApp({ modules: [contentModule], scopes: ['content:admin'], path: '/content/media' });
const png = (name: string, size = 1000) => new File([new Uint8Array(size)], name, { type: 'image/png' });

describe('media library', () => {
  it('uploads a dropped image and shows it first', async () => {
    const fake = useFakeContent();
    open();
    expect(await screen.findByText(/No images yet/)).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText('Upload images'), png('flow.png'));
    expect(await screen.findByText('flow.png')).toBeInTheDocument();
    expect(fake.media).toHaveLength(1);
  });

  it('refuses an image over 5 MB before sending it', async () => {
    const fake = useFakeContent();
    open();
    await screen.findByText(/No images yet/);
    await userEvent.upload(screen.getByLabelText('Upload images'), png('huge.png', 6 * 1024 * 1024));
    expect(await screen.findByText(/Images can be up to 5 MB/)).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('copies an image’s URL', async () => {
    const user = userEvent.setup();
    const fake = useFakeContent();
    fake.handle('POST', new URL('https://api.test/content/v1/admin/media'), png('flow.png'));
    open();
    const card = (await screen.findByText('flow.png')).closest('[data-media]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Copy URL' }));
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe('https://media.test/flow.png'),
    );
  });
});
