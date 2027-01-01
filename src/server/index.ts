import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { app } from "@/server/app";
import { startInvites } from "@/server/invites/sync";

const CLIENT_DIR = "dist/client";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const server = new Hono();
server.use(compress());
server.route("/", app);

server.use("*", async (c, next) => {
  await next();
  // Vite puts a hash in these file names, so their contents never change.
  const isHashed = c.req.path.startsWith("/assets/") && c.res.ok;
  c.header(
    "Cache-Control",
    isHashed ? `public, max-age=${ONE_YEAR_SECONDS}, immutable` : "no-cache",
  );
});
server.use("*", serveStatic({ root: CLIENT_DIR }));
// A file that's missing should say so, rather than answer with the app.
server.get("/assets/*", (c) => c.notFound());
server.get("*", serveStatic({ path: `${CLIENT_DIR}/index.html` }));

startInvites();
serve({ fetch: server.fetch, port: Number(process.env.PORT ?? 3000) }, ({ port }) =>
  console.log(`Push is running on port ${port}`),
);
