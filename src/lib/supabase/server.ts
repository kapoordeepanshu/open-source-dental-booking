import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** Acts as the signed-in person. Row-level security decides what they can do. */
export async function userDb() {
  const store = await cookies();
  return createServerClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Pages cannot set cookies. src/proxy.ts has already refreshed the session.
        }
      },
    },
  });
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Reads the public catalogue, with a visitor's rights. */
export function publicDb() {
  return createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
}

/**
 * Bypasses row-level security. Only use it after checking a signed link, or for
 * work no person asked for directly (emails, reminders).
 */
export function serverDb() {
  return createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, options);
}

/** Unwraps a Supabase result, or throws its error. */
export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<T>;
}
