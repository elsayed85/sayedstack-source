import { Badge, Group, Text, UnstyledButton } from '@mantine/core';
import { IconBriefcase, IconMessageCircle, IconQuestionMark } from '@tabler/icons-react';
import { relativeTime } from '@/shell';
import { askerName, type ThreadSummary } from '../api/types';
import classes from './InboxPage.module.css';

export function ThreadRow({
  thread: t,
  selected,
  onOpen,
  onPrefetch,
}: {
  thread: ThreadSummary;
  selected: boolean;
  onOpen: () => void;
  onPrefetch: () => void;
}) {
  const Icon = t.is_work ? IconBriefcase : t.kind === 'question' ? IconQuestionMark : IconMessageCircle;
  return (
    <UnstyledButton
      className={classes.row}
      data-selected={selected || undefined}
      aria-current={selected ? 'true' : undefined}
      onClick={onOpen}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
    >
      <Group gap="xs" wrap="nowrap">
        <Icon size={16} />
        <Text size="sm" fw={650} lineClamp={1}>
          {t.title || t.excerpt}
        </Text>
        {t.waiting && <span className={classes.dot} aria-label="Waiting for Sayed" />}
      </Group>
      <Text size="xs" c="dimmed" mt={6}>
        {askerName(t)} · {relativeTime(t.last_message_at)}
      </Text>
      {t.is_work && (
        <Text size="xs" mt={4}>
          {t.work_purpose} {t.work_company && `· ${t.work_company}`}
        </Text>
      )}
      <Group gap={5} mt={6}>
        {t.post && (
          <Badge size="xs" variant="light">
            About a post
          </Badge>
        )}
        {t.topic && (
          <Badge size="xs" variant="outline">
            {t.topic.name}
          </Badge>
        )}
        {t.kind === 'question' && t.like_count > 0 && (
          <Text size="xs" c="dimmed">
            ♥ {t.like_count}
          </Text>
        )}
      </Group>
    </UnstyledButton>
  );
}
