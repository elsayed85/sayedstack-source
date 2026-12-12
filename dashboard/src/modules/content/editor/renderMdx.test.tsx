import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderPreview } from './renderMdx';

function show(mdx: string) {
  const result = renderPreview(mdx);
  if ('error' in result) throw new Error(result.error.message);
  return render(<div>{result.node}</div>);
}

describe('renderPreview', () => {
  it('renders Markdown with GitHub extensions', () => {
    show('# Hello\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done');
    expect(screen.getByRole('heading', { level: 1, name: 'Hello' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('shows an article component as a labelled placeholder with its title', () => {
    show('<Callout tone="tip" title="Keep it small">\n  One server, one job.\n</Callout>');
    const box = screen.getByTestId('mdx-Callout');
    expect(box).toHaveTextContent('Callout');
    expect(box).toHaveTextContent('Keep it small');
    expect(box).toHaveTextContent('One server, one job.');
  });

  it('labels a self-closing component by its caption when it has no title', () => {
    show('<Figure src="https://media.test/a.png" alt="A diagram" caption="The flow" />');
    expect(screen.getByTestId('mdx-Figure')).toHaveTextContent('The flow');
  });

  it('marks a component the site does not know', () => {
    show('<Marquee>hi</Marquee>');
    expect(screen.getByTestId('mdx-Marquee')).toHaveTextContent('Not an article component');
  });

  it('drops expressions and ESM instead of running them', () => {
    show('Value: {1 + 1}\n\n<Chart labels={["a"]} />');
    expect(screen.queryByText(/2/)).not.toBeInTheDocument();
    expect(screen.getByTestId('mdx-Chart')).toBeInTheDocument();
  });

  it('returns the parser’s line and message for MDX that does not parse yet', () => {
    const result = renderPreview('Intro\n\n<Callout');
    expect('error' in result && result.error.line).toBe(3);
    expect('error' in result && result.error.message).toMatch(/.+/);
  });
});
