import { db, notConfigured, verifyWorkspace } from "@/lib/server/env";

interface Rec { kind: string; id: string; data: unknown; updatedAt: number }
const KINDS = new Set(["product", "retailer", "order", "payment", "visit", "user", "alias", "distributor", "move", "event", "rate"]);

/**
 * Two-way sync. Client pushes changed records and receives everything other
 * devices pushed since its last pull (by server-side synced_at, so device clock
 * skew doesn't matter). Record ids are client-generated and unique, so a retried
 * push is idempotent. Money and stock are append-only (payments, orders, stock
 * moves, audit events); clients merge status fields monotonically (a voided or
 * delivered record never goes back), so offline phones can't overwrite each other.
 */
export async function POST(req: Request) {
  const sb = db();
  if (!sb) return notConfigured("Cloud sync");
  const body = (await req.json().catch(() => null)) as { workspaceId?: string; secret?: string; push?: Rec[]; since?: number | null } | null;
  if (!body || !(await verifyWorkspace(body.workspaceId, body.secret))) return Response.json({ error: "unauthorised" }, { status: 401 });

  const serverTime = Date.now();
  const push = (body.push ?? []).filter((r) => r && KINDS.has(r.kind) && typeof r.id === "string" && Number.isFinite(r.updatedAt)).slice(0, 5000);
  if (push.length) {
    // keep the newer copy when the server already has one
    const { data: existing } = await sb.from("vk_records").select("kind,id,updated_at").eq("workspace_id", body.workspaceId!)
      .in("id", push.map((r) => r.id));
    const newer = new Map((existing ?? []).map((e) => [`${e.kind}:${e.id}`, Number(e.updated_at)]));
    const rows = push
      .filter((r) => (newer.get(`${r.kind}:${r.id}`) ?? -1) <= r.updatedAt)
      .map((r) => ({ workspace_id: body.workspaceId, kind: r.kind, id: r.id, data: r.data, updated_at: r.updatedAt, synced_at: serverTime }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from("vk_records").upsert(rows.slice(i, i + 500));
      if (error) return Response.json({ error: error.message }, { status: 500 });
    }
  }
  const { data, error } = await sb.from("vk_records").select("kind,id,data,updated_at").eq("workspace_id", body.workspaceId!)
    .gt("synced_at", body.since ?? -1).limit(10000);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({
    serverTime,
    records: (data ?? []).map((r) => ({ kind: r.kind, id: r.id, data: r.data, updatedAt: Number(r.updated_at) })),
  });
}
