import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(() => ({
  // `https://tire-pressure-calc.vercel.app/` serves the bundle from the domain
  // root, so absolute `/assets/...` URLs are what Vercel needs; GitHub Pages
  // project pages are hosted under a sub-path, where only `./` works
  // (`.clinerules` §7). Vercel sets `VERCEL=1` for every build it runs.
  base: process.env.VERCEL === '1' ? '/' : './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
}))

