import "server-only";
import { z } from "zod";

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url("must be your project URL, such as https://abcd.supabase.co"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1, "is missing"),
  SUPABASE_SECRET_KEY: z.string().min(1, "is missing"),
  APP_URL: z.url("must be the address of this site, such as https://book.example.com").transform((url) => url.replace(/\/+$/, "")),
  LINK_SECRET: z.string().min(32, "must be at least 32 characters"),
  CRON_SECRET: z.string().min(16, "must be at least 16 characters"),
  RESEND_API_KEY: optional,
  RESEND_WEBHOOK_SECRET: optional,
  EMAIL_FROM: optional,
});

let cached: z.infer<typeof schema> | undefined;

/** Checked on first use, so a missing setting gives one clear message. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${issue.path.join(".")} ${issue.message}`);
    throw new Error(`Check your environment variables (see .env.example):\n${problems.join("\n")}`);
  }
  if (result.data.RESEND_API_KEY && !result.data.EMAIL_FROM) {
    throw new Error("EMAIL_FROM is required when RESEND_API_KEY is set (see .env.example).");
  }
  cached = result.data;
  return cached;
}
