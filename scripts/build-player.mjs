import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { deflateRawSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

// Package the viewer once, before distribution. The exporter can then run
// and generate a complete file without fetching assets or sending any data.
export async function buildPlayer() {
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
    entryPoints: ['src/offline.tsx'],
    outfile: 'viewer.js',
    write: false,
    bundle: true,
    target: 'es2022',
    format: 'iife',
    minify: true,
    legalComments: 'none',
    loader: { '.woff2': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const js = outputFiles.find((file) => file.path.endsWith('.js')).text
  const css = outputFiles.find((file) => file.path.endsWith('.css')).text
  const licenses = await readFile(new URL('../public/licenses.txt', import.meta.url), 'utf8')
  const hash = createHash('sha256').update(js).digest('base64')
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
<title>Codex Wrapped</title>
<style>${css}</style>
</head><body>
<div id="root"><noscript>Open this file in a browser with JavaScript enabled.</noscript></div>
<script id="report" type="application/json">__WRAPPED_DATA__</script>
<script>${js}</script>
<pre hidden>${licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>
</body></html>`
  return deflateRawSync(html, { level: 9 }).toString('base64')
}
