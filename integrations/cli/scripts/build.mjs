import { chmodSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(rootDir, 'dist')

const external = [
  /^node:/,
  'graphql',
  'js-yaml',
  'tough-cookie',
  'undici',
  'zod',
]

async function bundleEntry(options) {
  await build({
    configFile: false,
    logLevel: 'warn',
    resolve: {
      conditions: ['node'],
    },
    build: {
      ssr: path.join(rootDir, options.entry),
      target: 'node20',
      outDir: distDir,
      emptyOutDir: options.emptyOutDir,
      minify: false,
      sourcemap: false,
      rollupOptions: {
        external,
        output: {
          format: 'es',
          entryFileNames: options.outFile,
          ...(options.banner ? { banner: options.banner } : {}),
        },
      },
    },
  })
}

await bundleEntry({
  entry: 'src/cli.ts',
  outFile: 'cli.js',
  emptyOutDir: true,
  banner: '#!/usr/bin/env node',
})

await bundleEntry({
  entry: 'src/index.ts',
  outFile: 'index.js',
  emptyOutDir: false,
})

chmodSync(path.join(distDir, 'cli.js'), 0o755)
