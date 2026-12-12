import { Button, MantineProvider, Modal, Stack, Text } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { RouterProvider, type createBrowserRouter } from 'react-router';
import { ApiProblem, ShellProvider, theme, type Config, type DashboardModule, type Session } from '@/shell';

type Router = ReturnType<typeof createBrowserRouter>;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Retry what may pass on a second try (network, 5xx, 429); never a 4xx answer.
        retry: (count, error) =>
          count < 2 &&
          (!(error instanceof ApiProblem) ||
            error.status === 0 ||
            error.status === 429 ||
            error.status >= 500),
      },
      mutations: { retry: false },
    },
  });
}

/** The session ended (refresh refused): offer sign-in. Open editors stash their edits before leaving. */
function SessionExpired({ session }: { session: Session }) {
  const [expired, setExpired] = useState(session.status() === 'expired');
  useEffect(() => session.subscribe((s) => setExpired(s === 'expired')), [session]);
  return (
    <Modal
      opened={expired}
      onClose={() => undefined}
      withCloseButton={false}
      title="Your session has ended"
      closeOnClickOutside={false}
      closeOnEscape={false}
    >
      <Stack>
        <Text size="sm">
          Sign in again to continue. Unsaved changes are kept and come back after you sign in.
        </Text>
        <Button onClick={() => void session.signIn()} data-autofocus>
          Sign in again
        </Button>
      </Stack>
    </Modal>
  );
}

export function AppRoot({
  config,
  session,
  queryClient,
  router,
  env,
}: {
  config: Config;
  session: Session;
  modules: DashboardModule[];
  queryClient: QueryClient;
  router: Router;
  /** Test mode avoids layout-based visibility checks in jsdom. */
  env?: 'default' | 'test';
}) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto" env={env}>
      <ShellProvider config={config} session={session}>
        <QueryClientProvider client={queryClient}>
          <ModalsProvider>
            <Notifications position="bottom-right" limit={4} />
            <RouterProvider router={router} />
            <SessionExpired session={session} />
          </ModalsProvider>
        </QueryClientProvider>
      </ShellProvider>
    </MantineProvider>
  );
}
