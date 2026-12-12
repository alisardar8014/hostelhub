import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const contractsSource = fileURLToPath(
  new URL('../packages/contracts/src/index.ts', import.meta.url),
);

export default defineConfig({
  resolve: { alias: { '@hostelhub/contracts': contractsSource } },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    exclude: ['test/**/*.integration.test.ts'],
  },
});
