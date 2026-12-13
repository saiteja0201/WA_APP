import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "./config";
import { requireAuth } from "./auth";
import { authRouter } from "./routes/auth";
import { whatsappRouter } from "./routes/whatsapp";
import { customersRouter } from "./routes/customers";
import { templatesRouter } from "./routes/templates";
import { campaignsRouter } from "./routes/campaigns";
import { dashboardRouter } from "./routes/dashboard";
import { webhookRouter } from "./routes/webhook";
import { resumeAll } from "./services/sender";

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);
app.use("/api/webhook", webhookRouter);
app.use("/api/whatsapp", requireAuth, whatsappRouter);
app.use("/api/customers", requireAuth, customersRouter);
app.use("/api/templates", requireAuth, templatesRouter);
app.use("/api/campaigns", requireAuth, campaignsRouter);
app.use("/api/dashboard", requireAuth, dashboardRouter);

// Serve the built web app (WA_WEBAPP/dist) so phone + PC use one URL
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = [
  path.resolve(here, "../../WA_WEBAPP/dist"),
  path.resolve(here, "../../fin_crm_webapp/dist"),
].find((p) => fs.existsSync(p)) ?? "";
if (dist) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

app.listen(config.port, "0.0.0.0", () => {
  console.log(`fin_crm_app listening on http://0.0.0.0:${config.port}`);
  void resumeAll();
});
