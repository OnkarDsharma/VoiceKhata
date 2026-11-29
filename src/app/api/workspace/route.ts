import { randomBytes } from "node:crypto";
import { db, notConfigured, sha256 } from "@/lib/server/env";

/** Create a cloud workspace. The secret is returned once and kept on the owner's devices. */
export async function POST(req: Request) {
  const sb = db();
  if (!sb) return notConfigured("Cloud sync");
  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const id = `ws_${randomBytes(6).toString("hex")}`;
  const secret = randomBytes(18).toString("base64url");
  const { error } = await sb.from("vk_workspaces").insert({ id, secret_hash: sha256(secret), name: String(body.name ?? "").slice(0, 120) });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ id, secret });
}
