import { randomUUID } from "node:crypto";
import pg from "pg";
import { inject } from "vitest";

export const pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 30 });

export async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}
export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  return (await rows<T>(sql, params))[0];
}

type Role = { role: "anon" } | { role: "service_role" } | { role: "authenticated"; userId: string };

/** Runs SQL the way the Supabase API does: as the caller's role, with their claims. */
export async function as(who: Role, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const claims = { role: who.role, ...("userId" in who ? { sub: who.userId } : {}) };
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query(`set local role ${who.role}`);
    const result = await client.query(sql, params);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function addService(options: Partial<{ duration: number; buffer: number; approval: boolean }> = {}) {
  const { id } = await one<{ id: string }>(
    `insert into services (name, duration_minutes, buffer_minutes, requires_approval)
     values ('Test service', $1, $2, $3) returning id`,
    [options.duration ?? 30, options.buffer ?? 0, options.approval ?? false],
  );
  return id;
}

/** A dentist who works 09:00 to 17:00 every day and offers the given services. */
export async function addDentist(...services: string[]) {
  const { id } = await one<{ id: string }>("insert into dentists (name) values ('Dr Test') returning id");
  await pool.query(
    "insert into working_hours (dentist_id, weekday, start_time, end_time) select $1, d, '09:00', '17:00' from generate_series(0, 6) d",
    [id],
  );
  for (const service of services) {
    await pool.query("insert into dentist_services (dentist_id, service_id) values ($1, $2)", [id, service]);
  }
  return id;
}

/** A clinic-time moment such as at(3, "10:00"): three days from now at ten. */
export async function at(days: number, time: string) {
  const { t } = await one<{ t: Date }>(
    `select (((now() at time zone c.timezone)::date + $1::int) + $2::time) at time zone c.timezone as t from clinic_settings c`,
    [days, time],
  );
  return t;
}

export const email = () => `${randomUUID()}@patients.example`;

export type Appointment = { id: string; dentist_id: string; status: string; starts_at: Date; patient_email: string };

export function book(options: {
  service: string;
  dentist?: string | null;
  start: Date;
  email?: string;
  name?: string;
  request?: string;
}) {
  return one<Appointment>("select * from book_appointment($1, $2, $3, $4, $5, '', '', $6)", [
    options.service,
    options.dentist ?? null,
    options.start,
    options.name ?? "Pat Example",
    options.email ?? email(),
    options.request ?? randomUUID(),
  ]);
}

export async function slots(service: string, dentist: string | null, days: number) {
  return rows<{ dentist_id: string; starts_at: Date }>(
    `select s.* from clinic_settings c,
       available_slots($1, $2, (now() at time zone c.timezone)::date + $3::int, (now() at time zone c.timezone)::date + $3::int) s`,
    [service, dentist, days],
  );
}

export async function settle<T>(work: Promise<T>[]) {
  const results = await Promise.allSettled(work);
  return {
    won: results.filter((r) => r.status === "fulfilled").map((r) => r.value),
    errors: results.filter((r) => r.status === "rejected").map((r) => (r.reason as Error).message),
  };
}

export async function addUser(role?: "admin" | "staff") {
  const id = randomUUID();
  await pool.query("insert into auth.users (id, email) values ($1, $2)", [id, email()]);
  if (role) await pool.query("insert into staff_members (user_id, email, role) values ($1, $2, $3)", [id, "s@x.example", role]);
  return { role: "authenticated" as const, userId: id };
}

export const emails = (appointment: string) =>
  rows<{ kind: string; to_email: string }>(
    "select kind, to_email from email_outbox where appointment_id = $1 order by created_at, kind",
    [appointment],
  );
