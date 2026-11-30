import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Every integration is optional. With no env vars set, VoiceKhata runs fully
// in the browser (demo mode). Set these on Vercel to switch features on.
export const env = {
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  sarvamKey: process.env.SARVAM_API_KEY,
  sarvamModel: process.env.SARVAM_STT_MODEL ?? "saarika:v2.5",
  geminiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL || "gemini-flash-latest",
  waToken: process.env.WHATSAPP_TOKEN,
  waPhoneId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  rzpKeyId: process.env.RAZORPAY_KEY_ID,
  rzpSecret: process.env.RAZORPAY_KEY_SECRET,
  rzpWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
};

export const configured = {
  sync: !!(env.supabaseUrl && env.supabaseKey),
  stt: !!(env.geminiKey || env.sarvamKey),
  /** Which cloud speech service /api/stt uses first (a name, not a secret). */
  sttProvider: env.geminiKey ? "gemini" : env.sarvamKey ? "sarvam" : null,
  tts: !!env.sarvamKey,
  whatsapp: !!(env.waToken && env.waPhoneId),
  payments: !!(env.rzpKeyId && env.rzpSecret),
};

let client: SupabaseClient | null = null;
export function db() {
  if (!configured.sync) return null;
  client ??= createClient(env.supabaseUrl!, env.supabaseKey!, { auth: { persistSession: false } });
  return client;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function verifyWorkspace(id: unknown, secret: unknown) {
  const sb = db();
  if (!sb || typeof id !== "string" || typeof secret !== "string") return false;
  const { data } = await sb.from("vk_workspaces").select("secret_hash").eq("id", id).maybeSingle();
  return !!data && safeEqual(data.secret_hash, sha256(secret));
}

export const notConfigured = (what: string) => Response.json({ error: `${what} is not configured on this server` }, { status: 501 });
