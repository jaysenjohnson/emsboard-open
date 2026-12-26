import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// The built app is served by the Node server from the site root.
// In development, API calls are proxied to a running server (default http://localhost:3001).
const target = process.env.EMSBOARD_API || 'http://localhost:3001';
export default defineConfig({
  base: '/',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': target, '/uploads': target, '/emsboard-logo.png': target, '/agency-logos': target, '/ws': { target, ws: true } } },
  // The PDF reader (about 500 kB) only downloads when someone imports a checklist from a PDF, so the size warning is raised just above it.
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 600 }
});
