/** Renders the real app shell (providers, router, layout) around test modules, with a fake session. */
import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { AppRoot, createQueryClient } from '@/app/App';
import { buildRoutes } from '@/app/router';
import type { DashboardModule, Session } from '@/shell';
import { config, ADMIN } from './auth-fixtures';

export function fakeSession(scopes: string[]): Session {
  const tokens = { accessToken: 'test-token', expiresAt: Date.now() + 600_000, scopes, user: { ...ADMIN } };
  return {
    start: async () => 'signed-in',
    accept: () => undefined,
    refresh: async () => 'test-token',
    getToken: async () => 'test-token',
    current: () => tokens,
    status: () => 'signed-in',
    scopes: () => scopes,
    signIn: async () => undefined,
    signOut: async () => undefined,
    wasSignedOut: () => false,
    subscribe: () => () => undefined,
    dispose: () => undefined,
  };
}

export function renderApp(options: {
  modules: DashboardModule[];
  scopes: string[];
  path?: string;
  session?: Session;
}) {
  const session = options.session ?? fakeSession(options.scopes);
  const router = createMemoryRouter(buildRoutes(options.modules, options.scopes), {
    initialEntries: [options.path ?? '/'],
  });
  const queryClient = createQueryClient();
  const utils = render(
    <AppRoot
      env="test"
      config={config}
      session={session}
      modules={options.modules}
      queryClient={queryClient}
      router={router}
    />,
  );
  return { ...utils, router, queryClient, session };
}
