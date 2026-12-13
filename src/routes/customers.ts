import { Router } from "express";
import { z } from "zod";
import { db } from "../db";
import { normalizePhone } from "../utils/phone";
import type { AuthedRequest } from "../auth";

export const customersRouter = Router();
const aid = (req: any) => (req as AuthedRequest).agentId;
const STATUSES = ["NEW", "INTERESTED", "FOLLOW_UP", "CLOSED", "NOT_INTERESTED"] as const;

// ---------- Groups ----------
customersRouter.get("/groups", async (req, res) => {
  const groups = await db.group.findMany({
    where: { agentId: aid(req) },
    orderBy: { name: "asc" },
    include: { _count: { select: { customers: true } } },
  });
  res.json(groups.map((g) => ({ id: g.id, name: g.name, count: g._count.customers })));
});

customersRouter.post("/groups", async (req, res) => {
  const p = z.object({ name: z.string().trim().min(1) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Group name required" });
  const g = await db.group.upsert({
    where: { agentId_name: { agentId: aid(req), name: p.data.name } },
    update: {},
    create: { agentId: aid(req), name: p.data.name },
  });
  res.json(g);
});

customersRouter.delete("/groups/:id", async (req, res) => {
  await db.group.deleteMany({ where: { id: req.params.id, agentId: aid(req) } });
  res.json({ ok: true });
});

// ---------- Customers ----------
customersRouter.get("/", async (req, res) => {
  const { q, groupId, status } = req.query as Record<string, string | undefined>;
  const where: any = { agentId: aid(req) };
  if (groupId) where.groupId = groupId;
  if (status && (STATUSES as readonly string[]).includes(status)) where.status = status;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || q } }];
  const rows = await db.customer.findMany({ where, orderBy: { createdAt: "desc" }, take: 500, include: { group: true } });
  res.json(rows);
});

const customerBody = z.object({
  name: z.string().trim().min(1),
  phone: z.string().min(1),
  offer: z.string().trim().optional().nullable(),
  groupId: z.string().optional().nullable(),
  status: z.enum(STATUSES).optional(),
  notes: z.string().optional().nullable(),
  followUpAt: z.string().optional().nullable(),
});

customersRouter.post("/", async (req, res) => {
  const p = customerBody.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Name and phone required" });
  const phone = normalizePhone(p.data.phone);
  if (!phone) return res.status(400).json({ error: "Invalid phone number" });
  try {
    const c = await db.customer.create({
      data: {
        agentId: aid(req), name: p.data.name, phone, offer: p.data.offer || null,
        groupId: p.data.groupId || null, status: p.data.status ?? "NEW", notes: p.data.notes || null,
        followUpAt: p.data.followUpAt ? new Date(p.data.followUpAt) : null,
      },
    });
    res.json(c);
  } catch (e: any) {
    if (e?.code === "P2002") return res.status(409).json({ error: "This number already exists" });
    throw e;
  }
});

customersRouter.put("/:id", async (req, res) => {
  const p = customerBody.partial().extend({ optedOut: z.boolean().optional() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid data" });
  const data: any = { ...p.data };
  if (p.data.phone) {
    const phone = normalizePhone(p.data.phone);
    if (!phone) return res.status(400).json({ error: "Invalid phone number" });
    data.phone = phone;
  }
  if ("followUpAt" in p.data) data.followUpAt = p.data.followUpAt ? new Date(p.data.followUpAt) : null;
  const r = await db.customer.updateMany({ where: { id: req.params.id, agentId: aid(req) }, data });
  if (!r.count) return res.status(404).json({ error: "Not found" });
  res.json(await db.customer.findUnique({ where: { id: req.params.id } }));
});

customersRouter.delete("/:id", async (req, res) => {
  await db.customer.deleteMany({ where: { id: req.params.id, agentId: aid(req) } });
  res.json({ ok: true });
});

/** Bulk import: the web app parses the CSV and posts rows [{name, phone, offer?}] */
customersRouter.post("/import", async (req, res) => {
  const p = z.object({
    groupName: z.string().trim().optional(),
    rows: z.array(z.object({ name: z.string().optional(), phone: z.string().optional(), offer: z.string().optional() })).max(5000),
  }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid import data" });

  let groupId: string | null = null;
  if (p.data.groupName) {
    const g = await db.group.upsert({
      where: { agentId_name: { agentId: aid(req), name: p.data.groupName } },
      update: {}, create: { agentId: aid(req), name: p.data.groupName },
    });
    groupId = g.id;
  }

  let added = 0, updated = 0, invalid = 0;
  for (const r of p.data.rows) {
    const phone = normalizePhone(r.phone || "");
    if (!phone) { invalid++; continue; }
    const name = (r.name || "").trim() || "Customer";
    const existing = await db.customer.findUnique({ where: { agentId_phone: { agentId: aid(req), phone } } });
    if (existing) {
      await db.customer.update({
        where: { id: existing.id },
        data: { name, ...(r.offer ? { offer: r.offer } : {}), ...(groupId ? { groupId } : {}) },
      });
      updated++;
    } else {
      await db.customer.create({ data: { agentId: aid(req), name, phone, offer: r.offer || null, groupId } });
      added++;
    }
  }
  res.json({ added, updated, invalid });
});
