import express from "express";
import { pathToFileURL } from "node:url";

export function createNotifierSimulator({ failRate = 0, delayMs = 0, random = Math.random } = {}) {
  const app = express();
  const delivered = new Map();
  app.use(express.json({ limit: "16kb" }));

  app.post("/notifications", async (request, response) => {
    const key = request.get("idempotency-key");
    if (!key || typeof request.body?.type !== "string") {
      return response.status(400).json({ error: "idempotency-key and type are required" });
    }
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (delivered.has(key)) {
      return response.status(200).json({ status: "duplicate", receivedAt: delivered.get(key).receivedAt });
    }
    if (random() < failRate) {
      return response.status(503).json({ error: "simulated_outage" });
    }
    const record = { ...request.body, receivedAt: new Date().toISOString() };
    delivered.set(key, record);
    console.log(`[notifier] ${record.type} pentru utilizatorul ${record.userId} (${record.course?.code ?? "?"})`);
    return response.status(202).json({ status: "accepted", receivedAt: record.receivedAt });
  });

  app.get("/notifications", (_request, response) => response.json({ data: [...delivered.values()] }));
  return { app, delivered };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.NOTIFIER_PORT ?? 4100);
  const { app } = createNotifierSimulator({
    failRate: Number(process.env.NOTIFIER_FAIL_RATE ?? 0),
    delayMs: Number(process.env.NOTIFIER_DELAY_MS ?? 0),
  });
  app.listen(port, "127.0.0.1", () => console.log(`Simulator notificări: http://127.0.0.1:${port}/notifications`));
}
