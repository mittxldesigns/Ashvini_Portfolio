import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // scripts/prerender.mjs reads this to preload each page's own code.
  build: { manifest: true },
})
