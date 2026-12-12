// Copy strings may link to other pages of the site with `[text](/path)`.
// Only site-relative paths are links; anything else stays plain text.

export type InlineSegment = { text: string; href?: string };

const linkPattern = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;

export function parseInlineLinks(text: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(linkPattern)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: text.slice(last, index) });
    segments.push({ text: match[1], href: match[2] });
    last = index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

export function stripInlineLinks(text: string): string {
  return text.replace(linkPattern, '$1');
}
