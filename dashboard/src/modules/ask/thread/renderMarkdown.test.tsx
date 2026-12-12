import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderMarkdown } from './renderMarkdown';
it('markdown preview does not render raw HTML', () => {
  const { container } = render(
    <>{renderMarkdown('<img src=x onerror=alert(1)>\n\n**Hello** [link](https://example.com)')}</>,
  );
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer');
});
