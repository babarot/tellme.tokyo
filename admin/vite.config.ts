import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      // the editor, and the preview's script and styles (src/api/frame.ts)
      input: { index: 'index.html', preview: 'preview.html' },
    },
  },
  server: {
    // the blog's plugins and Markdown settings, one level up (README.md)
    fs: { allow: ['..'] },
  },
});
