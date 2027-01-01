import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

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
  plugins: [react(), apiInDevelopment()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 3000 },
  build: isSsrBuild
    ? { ssr: "src/server/index.ts", outDir: "dist/server", copyPublicDir: false }
    : { outDir: "dist/client" },
}));
