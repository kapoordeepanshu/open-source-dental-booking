import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDentist, addService, addUser, as, at, book, one, pool, rows } from "./helpers";

const anon = { role: "anon" } as const;
let stranger: Awaited<ReturnType<typeof addUser>>;
let staff: typeof stranger;
let admin: typeof stranger;
let service: string;
let dentist: string;
let appointment: string;

const PRIVATE_TABLES = [
  "appointments", "appointment_details", "waitlist_entries", "waitlist_details", "slot_offers", "appointment_events",
  "email_outbox", "staff_members", "working_hours", "time_off", "clinic_private_settings",
];

beforeAll(async () => {
  [stranger, staff, admin] = [await addUser(), await addUser("staff"), await addUser("admin")];
  service = await addService();
  dentist = await addDentist(service);
  appointment = (await book({ service, dentist, start: await at(3, "10:00") })).id;
  await pool.query("select join_waitlist($1, null, 'W', 'w@x.example', '', current_date, current_date + 5, 'any')", [service]);
  await pool.query("insert into time_off (dentist_id, starts_at, ends_at) values ($1, now() + interval '300 days', now() + interval '301 days')", [dentist]);
});
afterAll(() => pool.end());

/** Either the grant is missing (an error) or row-level security hides every row. */
async function visible(who: Parameters<typeof as>[0], table: string) {
  try {
    return (await as(who, `select * from ${table}`)).rowCount;
  } catch (error) {
    expect((error as Error).message).toContain("permission denied");
    return 0;
  }
}

it("turns on row-level security for every table", async () => {
  const open = await rows("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
  expect(open).toEqual([]);
});

describe("visitors and signed-in users who are not staff", () => {
  it.each(PRIVATE_TABLES)("cannot read %s", async (table) => {
    expect(await visible(anon, table)).toBe(0);
    expect(await visible(stranger, table)).toBe(0);
    expect(await visible(staff, table)).toBeGreaterThan(0);
  });

  it("can read the public catalogue, without anything switched off", async () => {
    const hidden = await addService();
    await pool.query("update services set active = false where id = $1", [hidden]);
    for (const who of [anon, stranger]) {
      const ids = (await as(who, "select id from services")).rows.map((r) => r.id);
      expect(ids).toContain(service);
      expect(ids).not.toContain(hidden);
      expect((await as(who, "select name from clinic_settings")).rowCount).toBe(1);
    }
    expect((await as(staff, "select id from services where id = $1", [hidden])).rowCount).toBe(1);
  });

  it("cannot change anything", async () => {
    const attempts = [
      `insert into appointments (service_id, dentist_id, starts_at, source, patient_name, patient_phone) values ('${service}', '${dentist}', now() + interval '5 days', 'staff', 'X', '1')`,
      `update appointments set status = 'cancelled' where id = '${appointment}'`,
      `delete from appointments where id = '${appointment}'`,
      `update services set name = 'Hacked'`,
      `update clinic_settings set name = 'Hacked'`,
      `delete from working_hours`,
    ];
    for (const who of [anon, stranger]) {
      for (const sql of attempts) {
        const changed = await as(who, sql).then((r) => r.rowCount, () => 0);
        expect(changed, sql).toBe(0);
      }
    }
  });

  it("cannot make themselves staff", async () => {
    await expect(as(stranger, "insert into staff_members (user_id, email, role) values ($1, 'x', 'admin')", [stranger.userId])).rejects.toThrow("permission denied");
  });
});

it("keeps the patient functions for the server alone", async () => {
  const open = await rows<{ name: string }>(
    `select distinct p.proname as name from pg_proc p, unnest(array['anon', 'authenticated']) r
     where p.pronamespace = 'public'::regnamespace and has_function_privilege(r, p.oid, 'execute')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') order by 1`,
  );
  expect(open.map((o) => o.name).filter((n) => n !== "rls_auto_enable")).toEqual([
    "clinic_report", "free_slots", "set_dentist_services", "set_working_hours",
  ]);
  for (const who of [anon, stranger, staff]) {
    await expect(as(who, "select cancel_appointment($1)", [appointment])).rejects.toThrow("permission denied");
  }
  await expect(as(stranger, "select clinic_report(current_date, current_date)")).rejects.toThrow("not_allowed");
});

describe("staff", () => {
  it("run appointments and days off", async () => {
    const start = await at(3, "14:00");
    const added = await as(staff,
      "insert into appointments (service_id, dentist_id, starts_at, source, patient_name, patient_phone) values ($1, $2, $3, 'staff', 'Phone caller', '01234') returning id",
      [service, dentist, start]);
    const id = added.rows[0].id;
    expect((await as(staff, "update appointments set status = 'cancelled' where id = $1", [id])).rowCount).toBe(1);
    const history = await rows("select actor, actor_user, event from appointment_events where appointment_id = $1 order by id", [id]);
    expect(history).toEqual([
      { actor: "staff", actor_user: staff.userId, event: "booked" },
      { actor: "staff", actor_user: staff.userId, event: "cancelled" },
    ]);
    const off = await as(staff, "insert into time_off (dentist_id, starts_at, ends_at) values ($1, now() + interval '90 days', now() + interval '91 days') returning id", [dentist]);
    expect((await as(staff, "delete from time_off where id = $1", [off.rows[0].id])).rowCount).toBe(1);
  });

  it("still cannot double book", async () => {
    await expect(as(staff,
      "insert into appointments (service_id, dentist_id, starts_at, source, patient_name, patient_phone) values ($1, $2, $3, 'staff', 'Second', '2')",
      [service, dentist, await at(3, "10:15")])).rejects.toThrow("appointments_no_double_booking");
  });

  it("cannot delete appointments, edit history or change the clinic set-up", async () => {
    await expect(as(staff, "delete from appointments where id = $1", [appointment])).rejects.toThrow("permission denied");
    await expect(as(staff, "delete from appointment_events")).rejects.toThrow("permission denied");
    await expect(as(staff, "update appointments set created_at = now() where id = $1", [appointment])).rejects.toThrow("permission denied");
    expect((await as(staff, "update services set name = 'X' where id = $1", [service])).rowCount).toBe(0);
    expect((await as(staff, "update clinic_settings set name = 'X'")).rowCount).toBe(0);
    await expect(as(staff, "select set_working_hours($1, '[]')", [dentist])).rejects.toThrow("not_allowed");
  });

  it("cannot promote themselves", async () => {
    expect((await as(staff, "update staff_members set role = 'admin' where user_id = $1", [staff.userId])).rowCount).toBe(0);
  });
});

describe("admins", () => {
  it("set up services, hours and the team", async () => {
    expect((await as(admin, "update services set name = 'Renamed' where id = $1", [service])).rowCount).toBe(1);
    await as(admin, "select set_working_hours($1, $2)", [dentist, JSON.stringify([{ weekday: 1, start_time: "09:00", end_time: "12:00" }])]);
    expect(Number((await one("select count(*) from working_hours where dentist_id = $1", [dentist])).count)).toBe(1);
    expect((await as(admin, "update staff_members set role = 'staff' where user_id = $1", [staff.userId])).rowCount).toBe(1);
    expect((await as(admin, "update clinic_settings set name = 'Renamed clinic'")).rowCount).toBe(1);
  });
});
