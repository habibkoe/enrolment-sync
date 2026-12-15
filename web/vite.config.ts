import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import en from './src/i18n/en.json';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'english-document-title',
      transformIndexHtml(html) {
        const title = en['app.title'].replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        return html.replace('%APP_TITLE%', () => title);
      },
    },
  ],
  server: {
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.API_ORIGIN ?? 'http://127.0.0.1:8080',
        changeOrigin: false,
      },
    },
  },
});
