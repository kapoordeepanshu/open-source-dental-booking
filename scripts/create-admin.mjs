// npm run create-admin -- you@example.com "Your Name"
// Adds an admin, or sends an existing team member a new password link.
import { createClient } from "@supabase/supabase-js";

const [email, name = ""] = process.argv.slice(2);
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, APP_URL: app } = process.env;
if (!email?.includes("@")) {
  console.error('Usage: npm run create-admin -- you@example.com "Your Name"');
  process.exit(1);
}
if (!url || !key || !app) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL in .env.local first.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

async function link() {
  const invite = await db.auth.admin.generateLink({ type: "invite", email });
  if (!invite.error) return { ...invite.data, type: "invite" };
  if (invite.error.code !== "email_exists") throw invite.error;
  const recovery = await db.auth.admin.generateLink({ type: "recovery", email });
  if (recovery.error) throw recovery.error;
  return { ...recovery.data, type: "recovery" };
}

const { user, properties, type } = await link();
const { data: known } = await db.from("staff_members").select("user_id").eq("user_id", user.id).maybeSingle();
const { error } = known
  ? await db.from("staff_members").update({ role: "admin", ...(name && { full_name: name }) }).eq("user_id", user.id)
  : await db.from("staff_members").insert({ user_id: user.id, email: email.toLowerCase(), full_name: name, role: "admin" });
if (error) throw new Error(error.message);
console.log(`\n${email} is an admin. Open this link to choose a password. It works once and expires soon:\n`);
console.log(`${app.replace(/\/+$/, "")}/staff/set-password?type=${type}&token_hash=${properties.hashed_token}\n`);
