// :::img gives an image options that plain Markdown has no room for. It holds
// one image, or several to be shown side by side in one row (each its equal
// share of the width, so images of one aspect ratio line up).
//
//   :::img{width=300 scheme=dark}
//   ![alt](shot.png "caption")
//   :::
//
//   width   most it is shown at, in px; it still shrinks on narrow screens
//   scheme  light or dark: shown only in that color scheme (pair two blocks
//           for an image with a light and a dark version)
//   frame   a thin line around the image, for one whose edges are the page's
//           own background color (a white screenshot on a white page)
//
// An image's title becomes its caption. The image stays a Markdown image, so
// it is optimized like any other. Needs remark-directive before it.
import { eachContainer, element, imagesIn } from '../shared/directive';

export type ImgOptions = {
  /** directive name, default "img" */
  name?: string;
};

const SCHEMES = new Set(['light', 'dark']);

export default function remarkImg({ name = 'img' }: ImgOptions = {}) {
  return async (tree: any, file: any) => {
    await eachContainer(tree, name, (node) => {
      const where = `${file.path ?? 'post'}:${node.position?.start.line ?? '?'}`;
      const images = imagesIn(node);
      if (images.length === 0) throw new Error(`${where}: :::${name} holds an image, found none`);

      const { width, scheme, frame } = node.attributes ?? {};
      if (width !== undefined && !/^\d+$/.test(width)) throw new Error(`${where}: :::${name} width must be a number of px, got "${width}"`);
      if (scheme !== undefined && !SCHEMES.has(scheme)) throw new Error(`${where}: :::${name} scheme must be light or dark, got "${scheme}"`);
      if (frame !== undefined && frame !== '') throw new Error(`${where}: :::${name} frame takes no value, got "${frame}"`);

      const captioned = (image: any) => {
        const caption = image.title;
        image.title = null;
        return caption ? [image, element('figcaption', {}, [{ type: 'text', value: caption }])] : [image];
      };
      const children =
        images.length === 1
          ? captioned(images[0])
          : [element('div', { className: ['img-row'] }, images.map((image) => element('figure', { className: ['img-item'] }, captioned(image))))];
      return element(
        'figure',
        {
          className: ['img'],
          dataScheme: scheme,
          dataFrame: frame === undefined ? undefined : '',
          style: width ? `max-width:${width}px` : undefined,
        },
        children,
      );
    });
  };
}
