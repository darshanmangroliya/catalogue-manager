import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const API_URL = process.env.API_URL || 'http://localhost:4000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3006,
    strictPort: true, // fail with a clear message instead of silently moving to another port
    open: true,
    // The browser calls /api on the same address as the page; Vite forwards it to Express.
    // Same origin means the httpOnly login cookie just works, with no CORS setup.
    proxy: { '/api': { target: API_URL, changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 1000 },
})
