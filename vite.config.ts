import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const repoBase = '/lndn_garment_studio/'

function localArtworkPlugin(): Plugin {
  return {
    name: 'local-artwork',
    configureServer(server) {
      server.middlewares.use('/local-artwork', (req, res, next) => {
        const relative = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')
        const filePath = normalize(join(process.cwd(), 'local-artwork', relative))
        if (!filePath.startsWith(join(process.cwd(), 'local-artwork'))) {
          next()
          return
        }
        if (!existsSync(filePath) || !statSync(filePath).isFile()) {
          next()
          return
        }
        const type = extname(filePath) === '.png' ? 'image/png' : 'application/octet-stream'
        res.setHeader('Content-Type', type)
        createReadStream(filePath).pipe(res)
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), localArtworkPlugin()],
  // Production build and preview use the GitHub Pages project path.
  // The local dev server stays at the site root.
  base: mode === 'production' ? repoBase : '/',
  build: {
    assetsInlineLimit: 0,
    sourcemap: false,
  },
}))
