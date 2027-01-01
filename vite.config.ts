import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/** Runs the API inside the dev server, so there's one process and one origin to work with. */
function apiInDevelopment(): Plugin {
  return {
    name: "push-api",
    apply: "serve",
    async configureServer(server) {
      if (existsSync(".env")) process.loadEnvFile();
      server.middlewares.use(async (request, response, next) => {
        if (!request.url?.startsWith("/api/")) return next();
        try {
          const { app } = await server.ssrLoadModule("/src/server/app.ts");
          await getRequestListener(app.fetch)(request, response);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    react(),
    apiInDevelopment(),
    !isSsrBuild &&
      VitePWA({
        // src/serviceWorker.ts registers it, to choose when a new release takes over.
        injectRegister: false,
        registerType: "autoUpdate",
        manifest: {
          name: "Push Padel",
          short_name: "Push",
          description: "Private padel sessions, scores, and lifetime doubles ELO.",
          id: "/",
          start_url: "/",
          display: "standalone",
          background_color: "#f4e9cf",
          theme_color: "#f4e9cf",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{html,js,css,svg,png,webp}"],
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api\//],
          skipWaiting: true,
          clientsClaim: true,
        },
      }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 3000 },
  build: isSsrBuild
    ? { ssr: "src/server/index.ts", outDir: "dist/server", copyPublicDir: false }
    : { outDir: "dist/client" },
}));
