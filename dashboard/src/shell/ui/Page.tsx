import { Box } from '@mantine/core';
import type { ReactNode } from 'react';

/** Standard page padding and width. Full-bleed screens (the editor) skip it. */
export function Page({ children, width = 1200 }: { children: ReactNode; width?: number }) {
  return (
    <Box px={{ base: 'md', sm: 'xl' }} py="lg" maw={width} mx="auto">
      {children}
    </Box>
  );
}
