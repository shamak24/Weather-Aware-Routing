import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the Django API runs on :8000; proxy /api so the app uses
// same-origin URLs everywhere (matching the single-service production deploy).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // MapLibre + deck.gl are large but cache well as a separate vendor chunk.
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          map: ['maplibre-gl', 'react-map-gl/maplibre'],
          deck: ['@deck.gl/core', '@deck.gl/layers', '@deck.gl/mapbox'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
