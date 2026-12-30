// src/client/vite.config.js
import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig(({ command }) => {
  return {
    // Uses '/' during 'vite --host', and '/your-repo-name/' during 'vite build'
    base: command === 'build' ? '/Endian/' : '/',
    build: {
      outDir: 'dist',
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          game: resolve(__dirname, 'game.html'),
          settings: resolve(__dirname, 'settings.html'),
        },
        // Optional: only needed if you still want bundled JS in dist/scripts/
        output: {
          entryFileNames: 'scripts/[name]-[hash].js',
          chunkFileNames: 'scripts/[name]-[hash].js',
        },
      },
    },
  };
});