import { Alert, Button, Center, Code, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconCheck, IconRefresh } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { ApiProblem, describeProblem } from '../api/problem';

/** Anything thrown, as a problem a person can read. */
export function toProblem(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new ApiProblem({
    type: 'client-error',
    title: 'Something in the dashboard failed',
    status: 0,
    detail: message,
  });
}

function Reference({ value }: { value?: string | undefined }) {
  if (!value) return null;
  return (
    <Text size="xs" c="dimmed">
      Reference <Code>{value}</Code>
    </Text>
  );
}

/** Inline problem, for forms and panels. */
export function ProblemAlert({ error, onClose }: { error: unknown; onClose?: () => void }) {
  const { title, message, reference } = describeProblem(toProblem(error));
  return (
    <Alert
      color="red"
      variant="light"
      title={title}
      icon={<IconAlertTriangle size={18} />}
      withCloseButton={!!onClose}
      onClose={onClose}
    >
      <Stack gap={4}>
        {message && <Text size="sm">{message}</Text>}
        <Reference value={reference} />
      </Stack>
    </Alert>
  );
}

/** A whole page or panel that failed to load. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { title, message, reference } = describeProblem(toProblem(error));
  return (
    <Center py="xl">
      <Stack align="center" gap="xs" maw={420} ta="center">
        <ThemeIcon color="red" variant="light" size={44} radius="xl">
          <IconAlertTriangle size={24} />
        </ThemeIcon>
        <Title order={3}>{title}</Title>
        {message && <Text c="dimmed">{message}</Text>}
        <Reference value={reference} />
        {onRetry && (
          <Button variant="default" leftSection={<IconRefresh size={16} />} onClick={onRetry} mt="xs">
            Try again
          </Button>
        )}
      </Stack>
    </Center>
  );
}

/** Nothing here yet: say what it is and what to do next. */
export function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: ReactNode;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <Center py={56}>
      <Stack align="center" gap="xs" maw={420} ta="center">
        <ThemeIcon variant="light" size={48} radius="xl">
          {icon}
        </ThemeIcon>
        <Title order={3}>{title}</Title>
        {message && <Text c="dimmed">{message}</Text>}
        {action && <Group mt="xs">{action}</Group>}
      </Stack>
    </Center>
  );
}

export function notifyProblem(error: unknown, prefix?: string): void {
  const { title, message, reference } = describeProblem(toProblem(error));
  notifications.show({
    color: 'red',
    title: prefix ? `${prefix}: ${title}` : title,
    message: [message, reference && `Reference ${reference}`].filter(Boolean).join(' · ') || undefined,
    icon: <IconAlertTriangle size={18} />,
    autoClose: 8000,
  });
}

export function notifyDone(title: string, message?: ReactNode): void {
  notifications.show({ color: 'teal', title, message, icon: <IconCheck size={18} />, autoClose: 4000 });
}
