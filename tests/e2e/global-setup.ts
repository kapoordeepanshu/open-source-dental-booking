import { createClient } from "@supabase/supabase-js";
import { people, settings } from "./settings";

export default async function setup() {
  const db = createClient(settings.supabaseUrl, settings.secretKey, { auth: { persistSession: false } });
  for (const [role, person] of Object.entries(people)) {
    const { data, error } = await db.auth.admin.createUser({ ...person, email_confirm: true });
    if (error) {
      if (error.code === "email_exists") continue;
      throw error;
    }
    if (role === "stranger") continue;
    const { error: failed } = await db.from("staff_members").insert({ user_id: data.user.id, email: person.email, full_name: `E2E ${role}`, role }).select();
    if (failed) throw new Error(failed.message);
  }
}
