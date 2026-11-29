import { createHmac } from "node:crypto";
import { db, env, safeEqual } from "@/lib/server/env";

/**
 * Razorpay webhook (event: payment_link.paid / payment_link.partially_paid).
 * Verifies the signature, then writes a payment record into the workspace,
 * which every device picks up on its next sync — automatic reconciliation.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!env.rzpWebhookSecret) return Response.json({ error: "webhook not configured" }, { status: 501 });
  const expected = createHmac("sha256", env.rzpWebhookSecret).update(raw).digest("hex");
  if (!safeEqual(sig, expected)) return Response.json({ error: "bad signature" }, { status: 401 });

  const evt = JSON.parse(raw) as {
    event: string;
    payload?: { payment?: { entity?: { id: string; amount: number; method?: string; created_at?: number } }; payment_link?: { entity?: { notes?: Record<string, string> } } };
  };
  if (!["payment_link.paid", "payment_link.partially_paid"].includes(evt.event)) return Response.json({ ok: true, ignored: evt.event });
  const pay = evt.payload?.payment?.entity;
  const notes = evt.payload?.payment_link?.entity?.notes ?? {};
  const sb = db();
  if (!sb || !pay || !notes.workspace_id || !notes.retailer_id) return Response.json({ ok: true, stored: false });
  const t = Date.now();
  const record = {
    id: `rzp_${pay.id}`, retailerId: notes.retailer_id, amount: pay.amount / 100, mode: "link", source: "gateway",
    createdAt: (pay.created_at ?? t / 1000) * 1000, ref: `${notes.invoice_no ?? ""} ${pay.id}`.trim(), updatedAt: t,
  };
  const { error } = await sb.from("vk_records").upsert({ workspace_id: notes.workspace_id, kind: "payment", id: record.id, data: record, updated_at: t, synced_at: t });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true, stored: true });
}
