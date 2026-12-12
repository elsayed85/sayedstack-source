import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useDraft } from './useDraft';
it('reply keeps a draft across remounts and clears it on send', () => {
  const first = renderHook(() => useDraft('draft-thread'));
  act(() => first.result.current.setText('A reply in progress'));
  first.unmount();
  const second = renderHook(() => useDraft('draft-thread'));
  expect(second.result.current.text).toBe('A reply in progress');
  act(() => second.result.current.clear());
  expect(localStorage.getItem('ask:draft:draft-thread')).toBeNull();
});
