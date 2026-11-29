import { configured, env, notConfigured, verifyWorkspace } from "@/lib/server/env";

/**
 * Send a bill / reminder through the WhatsApp Business Cloud API.
 * Free-form text is only delivered inside the 24h customer-service window;
 * outside it Meta requires an approved template (WHATSAPP_TEMPLATE).
 * Requires a valid workspace so the endpoint can't be used as an open relay.
 */
export async function POST(req: Request) {
  if (!configured.whatsapp) return notConfigured("WhatsApp Business");
  const body = (await req.json().catch(() => null)) as { to?: string; text?: string; workspaceId?: string; secret?: string } | null;
  if (!body || !(await verifyWorkspace(body.workspaceId, body.secret))) return Response.json({ error: "unauthorised" }, { status: 401 });
  const to = String(body.to ?? "").replace(/\D/g, "");
  const msisdn = to.length === 10 ? `91${to}` : to;
  if (!/^91\d{10}$/.test(msisdn)) return Response.json({ error: "invalid Indian mobile number" }, { status: 400 });
  const text = String(body.text ?? "").slice(0, 4000);
  const template = process.env.WHATSAPP_TEMPLATE;
  const payload = template
    ? { messaging_product: "whatsapp", to: msisdn, type: "template", template: { name: template, language: { code: process.env.WHATSAPP_TEMPLATE_LANG ?? "en" }, components: [{ type: "body", parameters: [{ type: "text", text: text.slice(0, 1000) }] }] } }
    : { messaging_product: "whatsapp", to: msisdn, type: "text", text: { body: text, preview_url: true } };
  const res = await fetch(`https://graph.facebook.com/v21.0/${env.waPhoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.waToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return Response.json({ error: "whatsapp error", detail: json }, { status: 502 });
  return Response.json({ ok: true, id: (json as { messages?: { id: string }[] }).messages?.[0]?.id });
}
