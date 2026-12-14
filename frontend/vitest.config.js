import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Screen tests: each page runs in a pretend browser (jsdom) with the backend replaced by test data
// (see test/ui/setup.js). The plain logic tests in test/*.test.js run with Node's own test runner.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/ui/**/*.test.jsx'],
    setupFiles: ['test/ui/setup.js'],
    css: false,
    restoreMocks: false,
    testTimeout: 15000,
  },
})
