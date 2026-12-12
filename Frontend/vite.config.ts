import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const contractsSource = fileURLToPath(
  new URL('../packages/contracts/src/index.ts', import.meta.url),
);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    resolve: { alias: { '@hostelhub/contracts': contractsSource } },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      // Forward /api calls to the API during development (see Frontend/.env.example).
      proxy: { '/api': { target: env['API_PROXY_TARGET'] ?? 'http://127.0.0.1:4000' } },
    },
  };
});
