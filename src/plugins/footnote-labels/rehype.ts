// Renames what remark-rehype writes around footnotes: the heading of the
// footnote section (hidden, for screen readers) and the accessible name of the
// links back to the text. remark-rehype takes these once for the whole site
// (footnoteLabel, footnoteBackLabel); this sets them again for the files it
// runs on, such as the posts in another language.
export type FootnoteLabelOptions = {
  /** the section's heading */
  label?: string;
  /** each back link's accessible name */
  backLabel?: string;
};

export default function rehypeFootnoteLabels({ label, backLabel }: FootnoteLabelOptions = {}) {
  return (tree: any) => {
    const visit = (node: any) => {
      if (node.type === 'element') {
        if (label && node.properties?.id === 'footnote-label') node.children = [{ type: 'text', value: label }];
        if (backLabel && node.tagName === 'a' && node.properties?.dataFootnoteBackref !== undefined) node.properties.ariaLabel = backLabel;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
