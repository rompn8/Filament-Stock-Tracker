import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative base so the same build works on any host path (GitHub Pages, Firebase, Electron, Capacitor).
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from main.tsx, and only on the web (the Android app ships its files inside the APK).
      injectRegister: null,
      includeAssets: ['favicon.svg', 'icon-192.png'],
      manifest: {
        name: 'Peppercase Filament',
        short_name: 'Filament',
        description: 'Filament spool stock for Peppercase',
        theme_color: '#c8321e',
        background_color: '#f6f4f1',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
