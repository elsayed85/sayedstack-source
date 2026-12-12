import '@mantine/core/styles.layer.css';
import '@mantine/notifications/styles.layer.css';
import '@mantine/spotlight/styles.layer.css';
import '@mantine/dropzone/styles.layer.css';
import './app/global.css';
import { MantineProvider } from '@mantine/core';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { AppRoot, createQueryClient } from '@/app/App';
import { modules } from '@/app/registry';
import { buildRoutes } from '@/app/router';
import { SignIn } from '@/app/screens/SignIn';
import { completeSignIn, createSession, readConfig, requestedScopes, theme, toProblem } from '@/shell';

const root = createRoot(document.getElementById('root') as HTMLElement);
const show = (node: ReactNode) =>
  root.render(
    <StrictMode>
      <MantineProvider theme={theme} defaultColorScheme="auto">
        {node}
      </MantineProvider>
    </StrictMode>,
  );

async function boot() {
  if (import.meta.env.MODE === 'mock') (await import('../test/dev-mock')).installMockBackend();
  const config = readConfig(import.meta.env, window.location.origin);
  const session = createSession(config, requestedScopes(modules).split(' '));

  if (window.location.pathname === '/auth/callback') {
    try {
      const result = await completeSignIn(config, new URL(window.location.href));
      session.accept(result);
      window.history.replaceState(null, '', result.returnTo);
    } catch (error) {
      window.history.replaceState(null, '', '/');
      show(<SignIn onSignIn={() => session.signIn('/')} error={toProblem(error).message} />);
      return;
    }
  } else if ((await session.start()) === 'signed-out') {
    if (session.wasSignedOut()) {
      show(<SignIn onSignIn={() => session.signIn('/')} />);
    } else {
      await session.signIn();
    }
    return;
  }

  const router = createBrowserRouter(buildRoutes(modules, session.scopes()));
  root.render(
    <StrictMode>
      <AppRoot
        config={config}
        session={session}
        modules={modules}
        queryClient={createQueryClient()}
        router={router}
      />
    </StrictMode>,
  );
}

boot().catch((error: unknown) => {
  show(
    <SignIn onSignIn={() => Promise.resolve(window.location.assign('/'))} error={toProblem(error).message} />,
  );
});
