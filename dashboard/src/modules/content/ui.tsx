import { Badge, Group, Tooltip } from '@mantine/core';
import { exactTime, relativeTime } from '@/shell';
import { KIND_LABEL, type Kind, type Lang, type Status } from './api/types';

export function StatusBadge({ status }: { status: Status }) {
  return status === 'published' ? (
    <Badge color="teal" variant="dot">
      Published
    </Badge>
  ) : (
    <Badge color="gray" variant="dot">
      Draft
    </Badge>
  );
}

export function KindLabel({ kind }: { kind: Kind }) {
  return <>{KIND_LABEL[kind]}</>;
}

export function LangBadge({ lang }: { lang: Lang }) {
  return (
    <Badge variant="default" radius="sm" size="sm" fw={600}>
      {lang.toUpperCase()}
    </Badge>
  );
}

export function When({ at }: { at: string }) {
  return (
    <Tooltip label={exactTime(at)}>
      <time dateTime={at}>{relativeTime(at)}</time>
    </Tooltip>
  );
}

export function Chips({ names, max = 2 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <Group gap={4} wrap="nowrap">
      {shown.map((n) => (
        <Badge key={n} variant="light" color="gray" tt="none" fw={500}>
          {n}
        </Badge>
      ))}
      {names.length > max && (
        <Badge variant="transparent" color="gray">
          +{names.length - max}
        </Badge>
      )}
    </Group>
  );
}
