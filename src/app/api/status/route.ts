import { configured } from "@/lib/server/env";

/** Which optional integrations are switched on (booleans only, never secrets). */
export async function GET() {
  return Response.json(configured);
}
