import { useEffect } from 'react';
import { isTyping } from '@/shell';
export function useInboxKeys(handlers: Record<string, () => void>) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const handler = handlers[event.key];
      if (handler) {
        event.preventDefault();
        handler();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [handlers]);
}
