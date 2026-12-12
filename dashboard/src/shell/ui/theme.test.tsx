import { Button, MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { theme } from './theme';

describe('theme', () => {
  it('uses one primary colour and small radii for a dense admin UI', () => {
    expect(theme.primaryColor).toBe('indigo');
    expect(theme.defaultRadius).toBe('sm');
  });

  it.each(['light', 'dark'] as const)('renders components in the %s scheme without errors', (scheme) => {
    const error = vi.spyOn(console, 'error');
    render(
      <MantineProvider theme={theme} forceColorScheme={scheme}>
        <Button>Save</Button>
      </MantineProvider>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(error).not.toHaveBeenCalled();
  });
});
