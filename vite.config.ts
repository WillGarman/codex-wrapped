import { readFile } from 'node:fs/promises'
import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { shareResponse } from './server/share.ts'

// Use the same preview handler for local development, production builds and tests.
function shareLinks(): Plugin {
  const font = readFile(
    'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  )
  function middleware(getShell: () => Promise<string>): Connect.NextHandleFunction {
    return async (req, res, next) => {
      if (!req.url?.startsWith('/share/')) return next()
      try {
        const url = new URL(req.url, 'http://' + req.headers.host)
        const result = await shareResponse(
          url.pathname,
          req.method!,
          url.origin,
          await getShell(),
          await font,
        )
        res.statusCode = result.status
        result.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(Buffer.from(await result.arrayBuffer()))
      } catch (error) {
        next(error)
      }
    }
  }
  return {
    name: 'share-links',
    configureServer(server) {
      server.middlewares.use(
        middleware(async () =>
          server.transformIndexHtml('/', await readFile('index.html', 'utf8')),
        ),
      )
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(() => readFile('dist/index.html', 'utf8')))
    },
  }
}

export default defineConfig({ plugins: [react(), shareLinks()], build: { target: 'es2022' } })
