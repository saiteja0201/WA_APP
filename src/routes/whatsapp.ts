import { Router } from "express";
import { db } from "../db";
import { config } from "../config";
import { wa } from "../services/wa";
import type { AuthedRequest } from "../auth";

export const whatsappRouter = Router();

async function agentSession(agentId: string) {
  const agent = await db.agent.findUniqueOrThrow({ where: { id: agentId } });
  let sid = agent.waSessionId;
  if (!sid) {
    sid = `fincrm-${agent.id}`;
    await db.agent.update({ where: { id: agent.id }, data: { waSessionId: sid } });
  }
  await wa.ensureSession(sid, `FinCRM ${agent.name}`);
  return sid;
}

whatsappRouter.get("/status", async (req, res) => {
  try {
    const sid = await agentSession((req as AuthedRequest).agentId);
    res.json(await wa.status(sid));
  } catch (e: any) {
    res.status(502).json({ error: "Cannot reach WA-AKG: " + (e?.message || e), status: "ENGINE_DOWN" });
  }
});

/** Start the session and return the current QR (poll this until connected). */
whatsappRouter.post("/connect", async (req, res) => {
  try {
    const sid = await agentSession((req as AuthedRequest).agentId);
    let st = await wa.status(sid);
    if (st.status === "CONNECTED") return res.json({ ...st, qr: null });
    if (["STOPPED", "DISCONNECTED", "NOT_CREATED", "UNKNOWN"].includes(st.status)) await wa.start(sid);
    const qr = await wa.qr(sid);
    st = await wa.status(sid);
    // Opt-out (STOP) messages arrive through this webhook
    wa.registerWebhook(sid, `${config.publicUrl}/api/webhook/wa?secret=${config.webhookSecret}`, config.webhookSecret).catch(() => {});
    res.json({ ...st, qr });
  } catch (e: any) {
    res.status(502).json({ error: "Cannot reach WA-AKG: " + (e?.message || e) });
  }
});

whatsappRouter.post("/logout", async (req, res) => {
  try {
    const sid = await agentSession((req as AuthedRequest).agentId);
    await wa.logout(sid);
    res.json({ ok: true });
  } catch (e: any) {
    res.status(502).json({ error: String(e?.message || e) });
  }
});
