import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || "dev-secret",
  waBaseUrl: (process.env.WA_BASE_URL || "http://localhost:3000").replace(/\/$/, ""),
  waApiKey: process.env.WA_API_KEY || "",
  publicUrl: (process.env.PUBLIC_URL || "http://localhost:4000").replace(/\/$/, ""),
  webhookSecret: process.env.WEBHOOK_SECRET || "",
};
