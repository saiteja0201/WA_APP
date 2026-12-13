import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import { renderTemplate, OPT_OUT_FOOTER } from "../utils/template";
import { kick } from "../services/sender";
import type { AuthedRequest } from "../auth";

export const campaignsRouter = Router();
const aid = (req: any) => (req as AuthedRequest).agentId;

function vars(c: { name: string; offer: string | null; phone: string }) {
  return { name: c.name, first_name: c.name.split(" ")[0], offer: c.offer ?? "", phone: c.phone };
}

/** Preview the first few rendered messages without sending anything. */
campaignsRouter.post("/preview", async (req, res) => {
  const p = z.object({ body: z.string().min(1), groupId: z.string().optional().nullable() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Message required" });
  const agent = await db.agent.findUniqueOrThrow({ where: { id: aid(req) } });
  const where = { agentId: aid(req), optedOut: false, ...(p.data.groupId ? { groupId: p.data.groupId } : {}) };
  const [count, sample] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, take: 3, orderBy: { createdAt: "asc" } }),
  ]);
  const footer = agent.optOutFooter ? OPT_OUT_FOOTER : "";
  res.json({ recipients: count, samples: sample.map((c) => ({ to: c.name, text: renderTemplate(p.data.body, vars(c)) + footer })) });
});

campaignsRouter.post("/", async (req, res) => {
  const p = z.object({
    name: z.string().trim().min(1),
    body: z.string().trim().min(1),
    groupId: z.string().optional().nullable(),
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Name and message required" });

  const agent = await db.agent.findUniqueOrThrow({ where: { id: aid(req) } });
  const customers = await db.customer.findMany({
    where: { agentId: aid(req), optedOut: false, ...(p.data.groupId ? { groupId: p.data.groupId } : {}) },
  });
  if (!customers.length) return res.status(400).json({ error: "No customers to send to" });

  const footer = agent.optOutFooter ? OPT_OUT_FOOTER : "";
  const campaign = await db.campaign.create({
    data: {
      agentId: aid(req), name: p.data.name, body: p.data.body, groupId: p.data.groupId || null,
      total: customers.length, status: "RUNNING",
      messages: {
        create: customers.map((c) => ({
          customerId: c.id, phone: c.phone, text: renderTemplate(p.data.body, vars(c)) + footer,
        })),
      },
    },
  });
  kick(aid(req));
  res.json(campaign);
});

campaignsRouter.get("/", async (req, res) => {
  res.json(await db.campaign.findMany({ where: { agentId: aid(req) }, orderBy: { createdAt: "desc" }, take: 100 }));
});

campaignsRouter.get("/:id", async (req, res) => {
  const c = await db.campaign.findFirst({
    where: { id: req.params.id, agentId: aid(req) },
    include: { messages: { include: { customer: { select: { name: true } } }, orderBy: { id: "asc" } } },
  });
  if (!c) return res.status(404).json({ error: "Not found" });
  res.json(c);
});

campaignsRouter.post("/:id/:action(pause|resume|cancel)", async (req, res) => {
  const map = { pause: "PAUSED", resume: "RUNNING", cancel: "CANCELLED" } as const;
  const status = map[req.params.action as keyof typeof map];
  const r = await db.campaign.updateMany({
    where: { id: req.params.id, agentId: aid(req), status: { in: ["RUNNING", "PAUSED"] } },
    data: { status },
  });
  if (!r.count) return res.status(400).json({ error: "Campaign is already finished" });
  if (status === "CANCELLED") {
    await db.campaignMessage.updateMany({ where: { campaignId: req.params.id, status: "PENDING" }, data: { status: "SKIPPED", error: "Cancelled" } });
  }
  if (status === "RUNNING") kick(aid(req));
  res.json({ ok: true });
});
