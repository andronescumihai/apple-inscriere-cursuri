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
  let inFlight = 0;
  server.on("request", (_request, response) => {
    inFlight += 1;
    response.once("close", () => { inFlight -= 1; });
  });
  const shutdown = () => {
    server.close();
    server.closeIdleConnections();
    const startedAt = Date.now();
    const exitWhenIdle = async () => {
      if (inFlight > 0 && Date.now() - startedAt < 5000) {
        setTimeout(exitWhenIdle, 50);
        return;
      }
      await db.serializeWrite(() => null);
      process.exit(0);
    };
    exitWhenIdle();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
