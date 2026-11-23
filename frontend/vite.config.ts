import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  publicDir: 'assets',
  server: {
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL || 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Os testes comparam endereços absolutos; não podem depender do ambiente local.
    env: { VITE_API_URL: 'http://localhost:3001' },
    setupFiles: ['./src/test-setup.ts'],
  },
})
