import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import type { AuthedRequest } from "../auth";

export const templatesRouter = Router();
const aid = (req: any) => (req as AuthedRequest).agentId;
const body = z.object({ name: z.string().trim().min(1), body: z.string().trim().min(1) });

templatesRouter.get("/", async (req, res) => {
  res.json(await db.template.findMany({ where: { agentId: aid(req) }, orderBy: { updatedAt: "desc" } }));
});

templatesRouter.post("/", async (req, res) => {
  const p = body.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Name and message required" });
  res.json(await db.template.create({ data: { ...p.data, agentId: aid(req) } }));
});

templatesRouter.put("/:id", async (req, res) => {
  const p = body.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Name and message required" });
  const r = await db.template.updateMany({ where: { id: req.params.id, agentId: aid(req) }, data: p.data });
  if (!r.count) return res.status(404).json({ error: "Not found" });
  res.json(await db.template.findUnique({ where: { id: req.params.id } }));
});

templatesRouter.delete("/:id", async (req, res) => {
  await db.template.deleteMany({ where: { id: req.params.id, agentId: aid(req) } });
  res.json({ ok: true });
});
