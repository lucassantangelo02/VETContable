import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Cuando Tauri lanza el dev server, expone esta variable. La usamos para HMR.
const host = process.env.TAURI_DEV_HOST;

// https://v2.tauri.app/start/frontend/vite/
export default defineConfig(async () => ({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // No mires la carpeta de Rust — la maneja Cargo
      ignored: ['**/src-tauri/**'],
    },
  },
}));
