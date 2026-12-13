import { config } from "../config";

/** Thin client for the WA-AKG gateway (the WhatsApp engine). */
async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(config.waBaseUrl + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": config.waApiKey,
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  return { ok: res.ok, status: res.status, json };
}

export const wa = {
  async ensureSession(sessionId: string, name: string) {
    const got = await call(`/api/sessions/${encodeURIComponent(sessionId)}`);
    if (got.ok) return;
    const created = await call(`/api/sessions`, { method: "POST", body: JSON.stringify({ name, sessionId }) });
    if (!created.ok) throw new Error(created.json?.message || "Could not create WhatsApp session in WA-AKG");
  },

  async status(sessionId: string) {
    const r = await call(`/api/sessions/${encodeURIComponent(sessionId)}`);
    if (!r.ok) return { exists: false, status: "NOT_CREATED", phone: null as string | null };
    const d = r.json?.data || {};
    const phone = d.me?.id ? String(d.me.id).split(":")[0].split("@")[0] : null;
    return { exists: true, status: String(d.status || "UNKNOWN"), phone };
  },

  async start(sessionId: string) {
    return call(`/api/sessions/${encodeURIComponent(sessionId)}/start`, { method: "POST", body: "{}" });
  },

  async logout(sessionId: string) {
    return call(`/api/sessions/${encodeURIComponent(sessionId)}/logout`, { method: "POST", body: "{}" });
  },

  async qr(sessionId: string): Promise<string | null> {
    const r = await call(`/api/sessions/${encodeURIComponent(sessionId)}/qr`);
    return r.ok ? r.json?.base64 || null : null;
  },

  async sendText(sessionId: string, phone: string, text: string) {
    const jid = encodeURIComponent(`${phone}@s.whatsapp.net`);
    const r = await call(`/api/messages/${encodeURIComponent(sessionId)}/${jid}/send`, {
      method: "POST",
      body: JSON.stringify({ message: { text } }),
    });
    if (!r.ok || r.json?.status === false) {
      throw new Error(r.json?.message || r.json?.error || `WA-AKG error ${r.status}`);
    }
  },

  async registerWebhook(sessionId: string, url: string, secret: string) {
    const list = await call(`/api/webhooks/${encodeURIComponent(sessionId)}`);
    const existing = (list.json?.data || []).find((w: any) => w.url === url);
    if (existing) return;
    await call(`/api/webhooks/${encodeURIComponent(sessionId)}`, {
      method: "POST",
      body: JSON.stringify({ name: "fin_crm opt-out", url, secret, events: ["message.received"] }),
    });
  },
};
