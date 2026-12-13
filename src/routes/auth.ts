import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "../db";
import { requireAuth, signToken, type AuthedRequest } from "../auth";

export const authRouter = Router();

authRouter.post("/login", async (req, res) => {
  const p = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Email and password required" });
  const agent = await db.agent.findUnique({ where: { email: p.data.email.toLowerCase() } });
  if (!agent || !(await bcrypt.compare(p.data.password, agent.passwordHash))) {
    return res.status(401).json({ error: "Wrong email or password" });
  }
  res.json({ token: signToken(agent.id), agent: { id: agent.id, name: agent.name, email: agent.email } });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const a = await db.agent.findUnique({ where: { id: (req as AuthedRequest).agentId } });
  if (!a) return res.status(401).json({ error: "Unauthorized" });
  const { passwordHash, ...safe } = a;
  res.json(safe);
});

authRouter.put("/settings", requireAuth, async (req, res) => {
  const p = z.object({
    name: z.string().min(1).optional(),
    dailyLimit: z.number().int().min(1).max(1000).optional(),
    minDelaySec: z.number().int().min(5).max(300).optional(),
    maxDelaySec: z.number().int().min(5).max(600).optional(),
    optOutFooter: z.boolean().optional(),
    password: z.string().min(6).optional(),
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid settings" });
  const { password, ...rest } = p.data;
  if (rest.minDelaySec && rest.maxDelaySec && rest.minDelaySec > rest.maxDelaySec) {
    return res.status(400).json({ error: "Min delay cannot be more than max delay" });
  }
  const a = await db.agent.update({
    where: { id: (req as AuthedRequest).agentId },
    data: { ...rest, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) },
  });
  const { passwordHash, ...safe } = a;
  res.json(safe);
});
