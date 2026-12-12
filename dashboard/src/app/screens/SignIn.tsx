import { Button, Center, Paper, Stack, Text, Title } from '@mantine/core';
import { IconBrandGithub } from '@tabler/icons-react';
import { useState } from 'react';

/** Shown after signing out, or when sign-in failed. Otherwise the app goes straight to Auth. */
export function SignIn({ onSignIn, error }: { onSignIn: () => Promise<void>; error?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Center mih="100vh" p="md">
      <Paper p="xl" maw={400} w="100%" radius="md" shadow="sm">
        <Stack gap="md">
          <Title order={2}>SayedStack dashboard</Title>
          <Text c={error ? 'red' : 'dimmed'}>{error ?? 'You are signed out.'}</Text>
          <Button
            size="md"
            leftSection={<IconBrandGithub size={18} />}
            loading={busy}
            data-autofocus
            autoFocus
            onClick={async () => {
              setBusy(true);
              await onSignIn();
            }}
          >
            Sign in with GitHub
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
