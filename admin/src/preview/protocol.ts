// Messages between the editor and the preview's iframe (same origin)
export type PreviewMessage =
  // the preview has loaded and can take a post
  | { type: 'ready' }
  // render this source; `path` is the post's path in the repository and
  // `raw` the raw.githubusercontent.com base its images and figures are under
  | { type: 'render'; path: string; text: string; raw: string };
