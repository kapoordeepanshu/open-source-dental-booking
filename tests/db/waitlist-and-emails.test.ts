import { afterAll, describe, expect, it } from "vitest";
import { addDentist, addService, addUser, at, book, email, emails, one, pool, rows, settle } from "./helpers";

afterAll(() => pool.end());

async function join(service: string, options: Partial<{ dentist: string; email: string; from: number; to: number; part: string }> = {}) {
  return one<{ id: string; patient_email: string }>(
    `select w.* from join_waitlist($1, $2, 'Wendy Wait', $3, '', current_date + $4::int, current_date + $5::int, $6) w`,
    [service, options.dentist ?? null, options.email ?? email(), options.from ?? 0, options.to ?? 10, options.part ?? "any"],
  );
}
const offersFor = (entry: string) =>
  rows<{ id: string; starts_at: Date; dentist_id: string }>("select * from slot_offers where waitlist_entry_id = $1", [entry]);

describe("waitlist", () => {
  it("offers a cancelled slot and gives it to the first person who claims it", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const start = await at(3, "10:00");
    const a = await book({ service, dentist, start });
    const entries = await Promise.all([join(service), join(service), join(service)]);
    await pool.query("select cancel_appointment($1)", [a.id]);

    const offers = (await Promise.all(entries.map((e) => offersFor(e.id)))).flat();
    expect(offers).toHaveLength(3);
    expect(offers.every((o) => o.starts_at.getTime() === start.getTime())).toBe(true);

    const { won, errors } = await settle(offers.map((o) => one<{ source: string }>("select * from claim_offer($1)", [o.id])));
    expect(won).toHaveLength(1);
    expect(won[0].source).toBe("waitlist");
    expect(errors).toEqual(["slot_taken", "slot_taken"]);
    const statuses = await rows<{ status: string }>("select status from waitlist_entries where id = any($1)", [entries.map((e) => e.id)]);
    expect(statuses.map((s) => s.status).sort()).toEqual(["booked", "waiting", "waiting"]);
  });

  it("returns the same appointment when the winner clicks twice", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    const entry = await join(service);
    await pool.query("select cancel_appointment($1)", [a.id]);
    const [offer] = await offersFor(entry.id);
    const first = await one("select * from claim_offer($1)", [offer.id]);
    const second = await one("select * from claim_offer($1)", [offer.id]);
    expect(second.id).toBe(first.id);
  });

  it("only offers slots that match the dates, dentist, time of day and length", async () => {
    const short = await addService({ duration: 30 });
    const long = await addService({ duration: 90 });
    const dentist = await addDentist(short, long);
    const other = await addDentist(short);
    const a = await book({ service: short, dentist, start: await at(3, "10:00") });
    await book({ service: short, dentist, start: await at(3, "09:30") });
    await book({ service: short, dentist, start: await at(3, "10:30") });
    const yes = await join(short, { part: "morning", dentist });
    const no = await Promise.all([
      join(short, { part: "afternoon" }),
      join(short, { dentist: other }),
      join(short, { from: 5, to: 8 }),
      join(long),
    ]);
    await pool.query("select cancel_appointment($1)", [a.id]);
    expect(await offersFor(yes.id)).toHaveLength(1);
    for (const entry of no) expect(await offersFor(entry.id)).toHaveLength(0);
  });

  it("also offers slots freed by a reschedule or a declined request", async () => {
    const service = await addService({ approval: true });
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    const b = await book({ service, dentist, start: await at(4, "10:00") });
    const entry = await join(service);
    await pool.query("select reschedule_appointment($1, null, $2)", [a.id, await at(5, "10:00")]);
    await pool.query("update appointments set status = 'declined' where id = $1", [b.id]);
    expect(await offersFor(entry.id)).toHaveLength(2);
  });

  it("does not offer people the slot they just gave up, and keeps one entry per person", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const person = email();
    const a = await book({ service, dentist, start: await at(3, "10:00"), email: person });
    const first = await join(service, { email: person });
    const again = await join(service, { email: person, to: 20 });
    expect(again.id).toBe(first.id);
    await pool.query("select cancel_appointment($1)", [a.id]);
    expect(await offersFor(first.id)).toHaveLength(0);
  });
});

describe("emails", () => {
  it("queues the right email for every step", async () => {
    await pool.query("update clinic_private_settings set notify_email = 'desk@clinic.example'");
    const service = await addService({ approval: true });
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    await pool.query("update appointments set status = 'confirmed' where id = $1", [a.id]);
    await pool.query("select reschedule_appointment($1, null, $2)", [a.id, await at(4, "10:00")]);
    await pool.query("select cancel_appointment($1)", [a.id]);
    const sent = await emails(a.id);
    expect(sent.filter((e) => e.to_email === a.patient_email).map((e) => e.kind)).toEqual([
      "booking_requested", "booking_confirmed", "booking_rescheduled", "booking_cancelled",
    ]);
    expect(sent.filter((e) => e.to_email === "desk@clinic.example").map((e) => e.kind)).toEqual([
      "staff_new_booking", "staff_rescheduled", "staff_cancelled",
    ]);
  });

  it("queues nothing when the booking fails", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const start = await at(3, "10:00");
    await book({ service, dentist, start });
    const loser = email();
    await expect(book({ service, dentist, start, email: loser })).rejects.toThrow("slot_taken");
    expect(await rows("select 1 from email_outbox where to_email = $1", [loser])).toHaveLength(0);
  });

  it("sends one reminder per appointment time", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const insert = (hours: number, bookedHoursAgo: number) =>
      one<{ id: string }>(
        `insert into appointments (service_id, dentist_id, starts_at, patient_name, patient_email)
         values ($1, $2, now() + make_interval(hours => $3), 'R', $4) returning id`, [service, dentist, hours, email()],
      ).then(async ({ id }) => {
        await pool.query("update appointments set scheduled_at = now() - make_interval(hours => $2) where id = $1", [id, bookedHoursAgo]);
        return id;
      });
    const due = await insert(20, 48);
    const later = await insert(40, 48);
    const justBooked = await insert(10, 0);
    await Promise.all([pool.query("select run_maintenance()"), pool.query("select run_maintenance()")]);
    await pool.query("select run_maintenance()");
    const reminders = async (id: string) => (await emails(id)).filter((e) => e.kind === "booking_reminder").length;
    expect(await reminders(due)).toBe(1);
    expect(await reminders(later)).toBe(0);
    expect(await reminders(justBooked)).toBe(0);
  });

  it("hands each queued email to one sender only", async () => {
    const before = await rows("select id from email_outbox where status = 'queued'");
    const batches = await Promise.all(Array.from({ length: 6 }, () => rows<{ id: string }>("select * from claim_emails(1000)")));
    const ids = batches.flat().map((e) => e.id);
    expect(ids.length).toBe(before.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("closes requests that nobody answered in time", async () => {
    const service = await addService({ approval: true });
    const dentist = await addDentist(service);
    const { id } = await one<{ id: string }>(
      "insert into appointments (service_id, dentist_id, starts_at, status, patient_name, patient_email) values ($1, $2, now() - interval '1 minute', 'pending', 'P', $3) returning id",
      [service, dentist, email()],
    );
    await pool.query("select run_maintenance()");
    expect((await one("select status from appointments where id = $1", [id])).status).toBe("declined");
  });
});

describe("guards", () => {
  it("keeps at least one admin", async () => {
    await pool.query("delete from staff_members where role = 'staff'");
    const admins = [await addUser("admin"), await addUser("admin")];
    const others = await rows<{ user_id: string }>("select user_id from staff_members where role = 'admin' and user_id <> all($1)", [admins.map((a) => a.userId)]);
    for (const o of others) await pool.query("delete from staff_members where user_id = $1", [o.user_id]);
    const { won, errors } = await settle(admins.map((a) => pool.query("delete from staff_members where user_id = $1", [a.userId])));
    expect(won).toHaveLength(1);
    expect(errors).toEqual(["last_admin"]);
  });

  it("counts requests per window", async () => {
    const key = email();
    const hits = await Promise.all(Array.from({ length: 8 }, () => one<{ ok: boolean }>("select hit_rate_limit($1, 5, 86400) as ok", [key])));
    expect(hits.filter((h) => h.ok)).toHaveLength(5);
  });

  it("rejects a time zone that does not exist", async () => {
    await expect(pool.query("update clinic_settings set timezone = 'Mars/Base'")).rejects.toThrow("invalid_timezone");
  });
});
