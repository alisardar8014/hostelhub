import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const contractsSource = fileURLToPath(
  new URL('../packages/contracts/src/index.ts', import.meta.url),
);

// Integration tests start a real mongod replica set through mongodb-memory-server.
// The first run downloads a mongod binary, so it needs network access and can be slow.
export default defineConfig({
  resolve: { alias: { '@hostelhub/contracts': contractsSource } },
  test: {
    environment: 'node',
    include: ['test/**/*.integration.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 1_800_000,
    fileParallelism: false,
  },
});
