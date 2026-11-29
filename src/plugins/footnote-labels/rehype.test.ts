import { describe, expect, it } from 'vitest';
import { render } from '../shared/test-utils';
import rehypeFootnoteLabels from './rehype';

const source = 'Text[^a] and more[^a].\n\n[^a]: A note.';

describe('rehypeFootnoteLabels', () => {
  it('renames the footnote heading and every back link', async () => {
    const html = await render(source, { gfm: true, rehype: [[rehypeFootnoteLabels, { label: 'Notes', backLabel: 'Back' }]] });
    expect(html).toContain('id="footnote-label">Notes</h2>');
    expect(html.match(/aria-label="Back"/g)).toHaveLength(2);
  });

  it('keeps what it is not given', async () => {
    const html = await render(source, { gfm: true, rehype: [[rehypeFootnoteLabels, { label: 'Notes' }]] });
    expect(html).toContain('aria-label="Back to reference 1"');
  });
});
