import { Router } from "express";
import { db } from "../db";
import { config } from "../config";
import { normalizePhone } from "../utils/phone";

/** Called by WA-AKG on every incoming message. Handles STOP/UNSUBSCRIBE and marks replies. */
export const webhookRouter = Router();

const STOP_WORDS = new Set(["stop", "unsubscribe", "cancel", "optout", "opt out"]);

webhookRouter.post("/wa", async (req, res) => {
  if (config.webhookSecret && req.query.secret !== config.webhookSecret) return res.status(401).end();
  res.json({ ok: true }); // answer fast, process after

  try {
    const { event, sessionId, data } = req.body || {};
    if (event !== "message.received" || !data || data.fromMe || data.isGroup) return;
    const phone = normalizePhone(String(data.from || "").split("@")[0]);
    if (!phone) return;
    const agent = await db.agent.findFirst({ where: { waSessionId: sessionId } });
    if (!agent) return;

    const text = String(typeof data.content === "string" ? data.content : data.content?.text ?? "").trim().toLowerCase();
    const customer = await db.customer.findUnique({ where: { agentId_phone: { agentId: agent.id, phone } } });
    if (!customer) return;

    await db.customer.update({
      where: { id: customer.id },
      data: {
        lastReplyAt: new Date(),
        ...(STOP_WORDS.has(text) ? { optedOut: true, status: "NOT_INTERESTED" } : {}),
        ...(customer.status === "NEW" && !STOP_WORDS.has(text) ? { status: "INTERESTED" } : {}),
      },
    });
  } catch (e) {
    console.error("[webhook] error", e);
  }
});
