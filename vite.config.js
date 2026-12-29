import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      workbox: {
        maximumFileSizeToCacheInBytes: 10485760, // 10 MB
        // Não precachear o SW do FCM, a base de admin nem chunks sob demanda
        // (hinários, 58 fases do casal, bible.json): eles ficam em runtimeCaching
        // CacheFirst assim que o usuário abre cada seção.
        globIgnores: [
          "**/firebase-messaging-sw.js",
          "**/assets/knowledgeBase-*.js",
          "**/assets/harpaCristaData-*.js",
          "**/assets/cantorCristaoData-*.js",
          "**/assets/fase*.js",
          "**/assets/bible-*.js",
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:bible|harpaCristaData|cantorCristaoData|fase).*\.js$/,
            handler: "CacheFirst",
            options: {
              cacheName: "biblos-content-chunks",
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 60, // 60 dias
              },
            },
          },
        ],
      },
      manifest: {
        name: "Biblos MF",
        short_name: "Biblos",
        description: "Biblos MF - Seu Espaço de Fé e Estudo",
        theme_color: "#ffffff",
        display: "standalone",
        scope: "/",
        start_url: "/",
        orientation: "portrait",
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
});
