import { Kbd } from '@mantine/core';
import { keyLabel } from './keys';

/** A keyboard hint, e.g. <Shortcut keys="mod+s" /> → ⌘S. */
export function Shortcut({ keys, size = 'xs' }: { keys: string; size?: 'xs' | 'sm' }) {
  return <Kbd size={size}>{keyLabel(keys)}</Kbd>;
}
