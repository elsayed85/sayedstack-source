import { Avatar, Button, Center, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import { notifyProblem, useShell } from '@/shell';

export function NotAuthorized() {
  const { session } = useShell();
  const user = session.current()?.user;
  return (
    <Center mih="100vh" p="md">
      <Paper p="xl" maw={440} w="100%" radius="md" shadow="sm">
        <Stack gap="md">
          <IconLock size={32} stroke={1.5} />
          <Title order={2}>This account can't use the dashboard</Title>
          <Text c="dimmed">Sign in with an admin account, or ask the owner for access.</Text>
          {user && (
            <Group gap="sm">
              <Avatar src={user.picture} alt="" radius="xl" size="sm">
                {user.login.slice(0, 1).toUpperCase()}
              </Avatar>
              <Text size="sm">
                Signed in as <b>{user.name || user.login}</b> ({user.login})
              </Text>
            </Group>
          )}
          <Group>
            <Button
              onClick={async () => {
                try {
                  await session.signOut();
                  window.location.assign('/');
                } catch (e) {
                  notifyProblem(e, "Couldn't sign out");
                }
              }}
            >
              Sign out
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Center>
  );
}
