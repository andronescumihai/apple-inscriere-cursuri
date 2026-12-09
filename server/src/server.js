import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db.js";
import { createApp } from "./http/app.js";

export function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = await createDatabase({ storage: config.databaseStorage, optimized: config.dbOptimized });
  const server = createServer(createApp({ db, config }));
  const url = await listen(server, config.port);
  console.log(`Aplicația Apple rulează la ${url} (bază de date: ${config.databaseStorage}, optimizat: ${config.dbOptimized})`);
  const shutdown = () => {
    server.close(async () => {
      await db.serializeWrite(() => null);
      await db.close();
      process.exit(0);
    });
    server.closeIdleConnections();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
