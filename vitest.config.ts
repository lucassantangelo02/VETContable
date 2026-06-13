import { defineConfig } from 'vitest/config';

// Tests del núcleo (funciones puras de parsing/normalización contable).
// Corren en Node, sin DOM ni Tauri: no tocan SQLite ni la red.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
