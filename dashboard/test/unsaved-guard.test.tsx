/** The "unsaved changes" guard asks before the tab closes, but not when the page leaves to sign in again. */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { runBeforeSignIn } from '@/shell/auth/stash';
import { useUnsavedGuard, type DashboardModule } from '@/shell';
import { renderApp } from './render';

function Dirty() {
  useUnsavedGuard(true);
  return <h1>Dirty page</h1>;
}

const dirtyModule: DashboardModule = {
  id: 'dirty',
  label: 'Dirty',
  scopes: ['dirty:admin'],
  basePath: '/dirty',
  home: '/dirty',
  routes: [{ index: true, element: <Dirty /> }],
  nav: [],
};

const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('unsaved changes guard', () => {
  it('asks before the tab leaves, except when it leaves for sign-in with the edits stashed', async () => {
    renderApp({ modules: [dirtyModule], scopes: ['dirty:admin'], path: '/dirty' });
    await screen.findByText('Dirty page');
    expect(unload()).toBe(true);
    runBeforeSignIn();
    expect(unload()).toBe(false);
  });
});
