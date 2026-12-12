import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createApiClient, type ApiClient } from './api/client';
import type { Session } from './auth/session';
import type { Config } from './config';

type Shell = {
  config: Config;
  session: Session;
  /** A typed client for one service's OpenAPI `paths`, sharing the session's token and refresh. */
  apiClient<Paths extends object>(baseUrl?: string): ApiClient<Paths>;
};

const ShellContext = createContext<Shell | null>(null);

export function ShellProvider({
  config,
  session,
  children,
}: {
  config: Config;
  session: Session;
  children: ReactNode;
}) {
  const value = useMemo<Shell>(
    () => ({
      config,
      session,
      apiClient: <Paths extends object>(baseUrl = config.apiBase) => createApiClient<Paths>(baseUrl, session),
    }),
    [config, session],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useShell needs a ShellProvider');
  return shell;
}
