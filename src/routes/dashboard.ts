import { Router } from "express";
import { db } from "../db";
import type { AuthedRequest } from "../auth";

export const dashboardRouter = Router();

dashboardRouter.get("/", async (req, res) => {
  const agentId = (req as AuthedRequest).agentId;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [agent, customers, byStatus, sentToday, followUps, running] = await Promise.all([
    db.agent.findUniqueOrThrow({ where: { id: agentId } }),
    db.customer.count({ where: { agentId } }),
    db.customer.groupBy({ by: ["status"], where: { agentId }, _count: true }),
    db.campaignMessage.count({ where: { campaign: { agentId }, status: "SENT", sentAt: { gte: today } } }),
    db.customer.findMany({
      where: { agentId, status: "FOLLOW_UP", followUpAt: { lte: new Date(Date.now() + 24 * 3600 * 1000) } },
      orderBy: { followUpAt: "asc" }, take: 20,
    }),
    db.campaign.findFirst({ where: { agentId, status: { in: ["RUNNING", "PAUSED"] } }, orderBy: { createdAt: "desc" } }),
  ]);
  res.json({
    customers,
    sentToday, dailyLimit: agent.dailyLimit,
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    followUps, activeCampaign: running,
  });
});
