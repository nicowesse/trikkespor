import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // npm run dev: forward API calls to the natively running backend (cargo run)
    proxy: {
      '/api': 'http://127.0.0.1:8081', //'http://localhost:8080',
      '/map': 'http://127.0.0.1:8081',
    },
  },
  optimizeDeps: {
    include: ['maplibre-gl', '@vis.gl/react-maplibre'],
  },
})
