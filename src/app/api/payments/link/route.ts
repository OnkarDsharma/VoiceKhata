import { configured, env, notConfigured, verifyWorkspace } from "@/lib/server/env";

/**
 * Create a Razorpay Payment Link for a bill. The workspace + retailer ids ride
 * along in `notes`, so the webhook can post the payment into the right ledger.
 */
export async function POST(req: Request) {
  if (!configured.payments) return notConfigured("Payment links");
  const b = (await req.json().catch(() => null)) as {
    amount?: number; invoiceNo?: string; retailerId?: string; retailerName?: string; phone?: string; workspaceId?: string; secret?: string;
  } | null;
  if (!b || !(await verifyWorkspace(b.workspaceId, b.secret))) return Response.json({ error: "unauthorised" }, { status: 401 });
  const amount = Math.round(Number(b.amount) * 100);
  if (!Number.isFinite(amount) || amount < 100 || amount > 50_00_000_00) return Response.json({ error: "invalid amount" }, { status: 400 });
  const phone = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
  const res = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${env.rzpKeyId}:${env.rzpSecret}`).toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount, currency: "INR", accept_partial: true,
      description: `Bill ${b.invoiceNo ?? ""}`.slice(0, 2048),
      reference_id: `${b.invoiceNo ?? "VK"}-${Date.now().toString(36)}`.slice(0, 40),
      customer: { name: String(b.retailerName ?? "").slice(0, 100), ...(phone.length === 10 ? { contact: `+91${phone}` } : {}) },
      notify: { sms: false, email: false },
      notes: { workspace_id: b.workspaceId, retailer_id: String(b.retailerId ?? ""), invoice_no: String(b.invoiceNo ?? "") },
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { short_url?: string; id?: string; error?: unknown };
  if (!res.ok) return Response.json({ error: "payment gateway error", detail: json.error }, { status: 502 });
  return Response.json({ url: json.short_url, id: json.id });
}
