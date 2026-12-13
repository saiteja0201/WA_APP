import { db } from "../db";
import { wa } from "./wa";

/**
 * Background sender. One message at a time per agent, with a random delay between
 * messages and a daily cap, so the WhatsApp number behaves like a human.
 */
const timers = new Map<string, NodeJS.Timeout>(); // agentId -> timer

const rand = (min: number, max: number) => Math.floor(min + Math.random() * (Math.max(max, min) - min + 1)) * 1000;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function kick(agentId: string, delayMs = 500) {
  if (timers.has(agentId)) return;
  timers.set(agentId, setTimeout(() => { timers.delete(agentId); void tick(agentId); }, delayMs));
}

async function tick(agentId: string) {
  try {
    const agent = await db.agent.findUnique({ where: { id: agentId } });
    if (!agent || !agent.waSessionId) return;

    const campaign = await db.campaign.findFirst({
      where: { agentId, status: "RUNNING" },
      orderBy: { createdAt: "asc" },
    });
    if (!campaign) return;

    // Daily cap: wait until tomorrow if reached
    const sentToday = await db.campaignMessage.count({
      where: { campaign: { agentId }, status: "SENT", sentAt: { gte: startOfToday() } },
    });
    if (sentToday >= agent.dailyLimit) {
      kick(agentId, 10 * 60 * 1000);
      return;
    }

    const msg = await db.campaignMessage.findFirst({
      where: { campaignId: campaign.id, status: "PENDING" },
      orderBy: { id: "asc" },
      include: { customer: true },
    });

    if (!msg) {
      await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED", completedAt: new Date() } });
      kick(agentId, 500); // maybe another campaign is queued
      return;
    }

    // Opted-out since the campaign was created?
    if (msg.customer.optedOut) {
      await db.campaignMessage.update({ where: { id: msg.id }, data: { status: "SKIPPED", error: "Opted out" } });
      kick(agentId, 200);
      return;
    }

    const st = await wa.status(agent.waSessionId);
    if (st.status !== "CONNECTED") {
      kick(agentId, 30_000); // WhatsApp not connected: wait and retry, don't burn the queue
      return;
    }

    try {
      await wa.sendText(agent.waSessionId, msg.phone, msg.text);
      await db.$transaction([
        db.campaignMessage.update({ where: { id: msg.id }, data: { status: "SENT", sentAt: new Date(), error: null } }),
        db.campaign.update({ where: { id: campaign.id }, data: { sent: { increment: 1 } } }),
        db.customer.update({ where: { id: msg.customerId }, data: { lastSentAt: new Date() } }),
      ]);
    } catch (e: any) {
      await db.$transaction([
        db.campaignMessage.update({ where: { id: msg.id }, data: { status: "FAILED", error: String(e?.message || e).slice(0, 500) } }),
        db.campaign.update({ where: { id: campaign.id }, data: { failed: { increment: 1 } } }),
      ]);
    }

    kick(agentId, rand(agent.minDelaySec, agent.maxDelaySec));
  } catch (e) {
    console.error("[sender] error", e);
    kick(agentId, 30_000);
  }
}

/** On server start, resume every agent that has running campaigns. */
export async function resumeAll() {
  const running = await db.campaign.findMany({ where: { status: "RUNNING" }, select: { agentId: true }, distinct: ["agentId"] });
  running.forEach((r) => kick(r.agentId, 3000));
}
