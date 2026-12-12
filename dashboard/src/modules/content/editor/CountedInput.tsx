import { Text } from '@mantine/core';

/** "42 / 60" under a field: green inside the range, orange outside, dimmed when empty. */
export function Counter({ length, min = 0, max }: { length: number; min?: number; max: number }) {
  const ok = length >= min && length <= max;
  return (
    <Text size="xs" c={length === 0 ? 'dimmed' : ok ? 'teal' : 'orange'} component="span">
      {length} / {min ? `${min}–${max}` : max}
    </Text>
  );
}
