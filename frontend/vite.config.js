import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const API_URL = process.env.API_URL || 'http://localhost:4000'

/**
 * `npm run dev` starts the website and the backend together, and the backend needs a few seconds to connect to
 * the database (longer for MongoDB Atlas). This plugin waits for the backend before opening the browser, and
 * until then answers /api calls itself with "503 starting" instead of letting the proxy print ECONNREFUSED
 * errors. The website retries those calls quietly (see src/api/client.js).
 */
function waitForBackend() {
  let ready = false
  let waiting = null

  async function backendAnswers() {
    try {
      const res = await fetch(`${API_URL}/api/health`, { signal: AbortSignal.timeout(1500) })
      return res.ok
    } catch {
      return false
    }
  }

  return {
    name: 'catalogue-manager:wait-for-backend',
    apply: 'serve',
    configureServer(server) {
      // Registered directly (not in a returned function), so it runs before Vite's own /api proxy.
      server.middlewares.use(async (req, res, next) => {
        if (ready || !req.url?.startsWith('/api')) return next()
        if (await backendAnswers()) {
          ready = true
          return next()
        }
        res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '1', 'X-Backend-Starting': '1' })
        res.end(JSON.stringify({ error: { message: 'The backend is still starting. One moment…' } }))
      })

      server.httpServer?.once('listening', () => {
        if (waiting) return
        const started = Date.now()
        let announced = false
        waiting = (async () => {
          await new Promise((r) => setTimeout(r, 300)) // let Vite finish printing its URLs first
          while (!(await backendAnswers())) {
            if (!announced && Date.now() - started > 1500) {
              server.config.logger.info('  Waiting for the backend to connect to the database before opening the browser…')
              announced = true
            }
            if (Date.now() - started > 120_000) {
              server.config.logger.warn('  The backend has not started after 2 minutes. Check the [api] lines above.')
              break
            }
            await new Promise((r) => setTimeout(r, 500))
          }
          ready = Date.now() - started <= 120_000
          if (ready && announced) server.config.logger.info('  Backend is ready.')
          server.openBrowser()
        })()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), waitForBackend()],
  server: {
    port: 3006,
    strictPort: true, // fail with a clear message instead of silently moving to another port
    open: false, // opened by waitForBackend() once the backend answers
    // The browser calls /api on the same address as the page; Vite forwards it to Express.
    // Same origin means the httpOnly login cookie just works, with no CORS setup.
    proxy: { '/api': { target: API_URL, changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 1000 },
})
