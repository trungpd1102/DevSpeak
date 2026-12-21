import { build } from 'esbuild';

/**
 * Bundles the Lambda entry into dist/api/lambda.mjs. The AWS SDK is already in the
 * Node 22 runtime, so it stays external; everything else, including the shared
 * folder in ../dev-speak/src/shared, goes into the one file.
 */
await build({
  entryPoints: ['src/entry/http/lambda.ts'],
  outfile: 'dist/api/lambda.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  minify: false,
  external: ['@aws-sdk/*'],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
