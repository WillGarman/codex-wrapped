import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

// Bundle the exact Vite entrypoint and the site's font with the Vercel function.
// Neither the HTML handler nor the image renderer needs to fetch other assets.
const html = await readFile('dist/index.html', 'utf8')
if (!html.includes('<!-- social:start -->') || !html.includes('<!-- social:end -->'))
  throw new Error('Missing share metadata markers in the built HTML')
await build({
  stdin: {
    contents: `export { shareResponse } from './server/share.ts'
      export { default as shell } from './dist/index.html'
      export { default as font } from './node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'`,
    resolveDir: process.cwd(),
  },
  loader: { '.html': 'text', '.woff2': 'binary' },
  platform: 'node',
  target: 'node22',
  bundle: true,
  format: 'esm',
  external: ['@napi-rs/canvas'],
  outfile: 'server/bundle.mjs',
})
