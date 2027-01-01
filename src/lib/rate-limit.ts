import "server-only";
import { headers } from "next/headers";
import { fingerprint } from "@/lib/links";
import { must, serverDb } from "@/lib/supabase/server";

/** True while this visitor is under the limit. Counted in the database, so it holds across servers. */
export async function underLimit(action: string, max: number, windowSeconds: number) {
  const list = await headers();
  const ip = list.get("x-real-ip") ?? list.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  return must(
    await serverDb().rpc("hit_rate_limit", {
      p_key: `${action}:${fingerprint(ip)}`,
      p_max: max,
      p_window_seconds: windowSeconds,
    }),
  ) as boolean;
}

export const LIMIT_MESSAGE = "That's a lot of requests in a short time. Wait a while, or call the clinic.";
