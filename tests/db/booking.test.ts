import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { addDentist, addService, at, book, email, one, pool, rows, settle, slots } from "./helpers";

afterAll(() => pool.end());

describe("double booking", () => {
  it("gives one slot to exactly one of 25 people who book at the same moment", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const start = await at(3, "10:00");
    const { won, errors } = await settle(Array.from({ length: 25 }, () => book({ service, dentist, start })));
    expect(won).toHaveLength(1);
    expect(errors).toHaveLength(24);
    expect(new Set(errors)).toEqual(new Set(["slot_taken"]));
  });

  it("spreads simultaneous 'any dentist' bookings over the dentists who are free", async () => {
    const service = await addService();
    const dentists = [await addDentist(service), await addDentist(service), await addDentist(service)];
    const start = await at(3, "11:00");
    const { won } = await settle(Array.from({ length: 12 }, () => book({ service, start })));
    expect(won.map((a) => a.dentist_id).sort()).toEqual([...dentists].sort());
  });

  it("rejects overlapping times of different lengths", async () => {
    const long = await addService({ duration: 90 });
    const short = await addService({ duration: 30 });
    const dentist = await addDentist(long, short);
    await book({ service: long, dentist, start: await at(3, "10:00") });
    await expect(book({ service: short, dentist, start: await at(3, "11:00") })).rejects.toThrow("slot_taken");
    await expect(book({ service: long, dentist, start: await at(3, "09:00") })).rejects.toThrow("slot_taken");
    await expect(book({ service: short, dentist, start: await at(3, "11:30") })).resolves.toMatchObject({ status: "confirmed" });
  });

  it("is enforced by the table itself, even for a direct insert", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const insert = () =>
      at(4, "10:00").then((start) =>
        pool.query(
          "insert into appointments (service_id, dentist_id, starts_at, source, patient_name, patient_phone) values ($1, $2, $3, 'staff', $4, '1')",
          [service, dentist, start, randomUUID()],
        ),
      );
    await insert();
    await expect(insert()).rejects.toThrow("appointments_no_double_booking");
  });

  it("keeps clean-up time free after an appointment", async () => {
    const service = await addService({ duration: 30, buffer: 15 });
    const dentist = await addDentist(service);
    await book({ service, dentist, start: await at(3, "10:00") });
    await expect(book({ service, dentist, start: await at(3, "10:30") })).rejects.toThrow("slot_taken");
    await expect(book({ service, dentist, start: await at(3, "10:45") })).resolves.toBeTruthy();
  });
});

describe("duplicate booking", () => {
  it("returns the first booking when a form is submitted twice at once", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const same = { service, dentist, start: await at(5, "10:00"), email: email(), request: randomUUID() };
    const results = await Promise.all([book(same), book(same), book(same)]);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
  });

  it("stops one person holding two overlapping appointments, but lets a parent book two children", async () => {
    const service = await addService();
    const [a, b] = [await addDentist(service), await addDentist(service)];
    const start = await at(5, "11:00");
    const parent = email();
    await book({ service, dentist: a, start, email: parent, name: "Ana Lee" });
    await expect(book({ service, dentist: b, start, email: parent.toUpperCase(), name: "ana lee " })).rejects.toThrow("duplicate_booking");
    await expect(book({ service, dentist: b, start, email: parent, name: "Tom Lee" })).resolves.toBeTruthy();
  });

  it("limits how many upcoming appointments one email address can hold", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const person = email();
    for (const time of ["09:00", "10:00", "11:00", "12:00", "13:00"]) {
      await book({ service, dentist, start: await at(6, time), email: person });
    }
    await expect(book({ service, dentist, start: await at(6, "14:00"), email: person })).rejects.toThrow("too_many_bookings");
  });
});

describe("approval", () => {
  it("holds the slot while a request waits, and frees it when staff decline", async () => {
    const service = await addService({ approval: true });
    const dentist = await addDentist(service);
    const start = await at(3, "10:00");
    const request = await book({ service, dentist, start });
    expect(request.status).toBe("pending");
    await expect(book({ service, dentist, start })).rejects.toThrow("slot_taken");
    await pool.query("update appointments set status = 'declined' where id = $1", [request.id]);
    await expect(book({ service, dentist, start })).resolves.toBeTruthy();
  });

  it("does not let a closed appointment come back", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    await pool.query("select cancel_appointment($1)", [a.id]);
    await expect(pool.query("update appointments set status = 'confirmed' where id = $1", [a.id])).rejects.toThrow("appointment_closed");
  });
});

describe("free slots", () => {
  it("follows working hours, lunch breaks and days off", async () => {
    const service = await addService({ duration: 60 });
    const dentist = await addDentist(service);
    await pool.query("delete from working_hours where dentist_id = $1", [dentist]);
    await pool.query(
      "insert into working_hours (dentist_id, weekday, start_time, end_time) select $1, d, s::time, e::time from generate_series(0, 6) d, (values ('09:00', '12:00'), ('13:00', '15:00')) v(s, e)",
      [dentist],
    );
    const starts = (await slots(service, dentist, 3)).map((s) => s.starts_at.getTime());
    expect(starts).toContain((await at(3, "11:00")).getTime());
    expect(starts).not.toContain((await at(3, "11:15")).getTime());
    expect(starts).toContain((await at(3, "14:00")).getTime());
    expect(starts).not.toContain((await at(3, "14:15")).getTime());

    await pool.query("insert into time_off (dentist_id, starts_at, ends_at) values ($1, $2, $3)", [dentist, await at(3, "00:00"), await at(4, "00:00")]);
    expect(await slots(service, dentist, 3)).toHaveLength(0);
    expect(await slots(service, dentist, 4)).not.toHaveLength(0);
  });

  it("closes every dentist when the clinic is closed", async () => {
    const service = await addService();
    await addDentist(service);
    const { id } = await one<{ id: string }>("insert into time_off (starts_at, ends_at) values ($1, $2) returning id", [await at(20, "00:00"), await at(21, "00:00")]);
    expect(await slots(service, null, 20)).toHaveLength(0);
    await pool.query("delete from time_off where id = $1", [id]);
  });

  it("refuses times outside hours, in the past, too soon or too far ahead", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    for (const start of [await at(3, "08:00"), await at(3, "10:07"), await at(-1, "10:00"), await at(61, "10:00")]) {
      await expect(book({ service, dentist, start })).rejects.toThrow("slot_taken");
    }
    expect((await slots(service, dentist, 0)).every((s) => s.starts_at.getTime() >= Date.now() + 119 * 60_000)).toBe(true);
  });

  it("keeps 09:00 at 09:00 when the clocks change", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    await pool.query("update clinic_settings set max_advance_days = 365");
    try {
      const hours = await rows<{ h: string }>(
        `select distinct to_char(min(s.starts_at at time zone 'Europe/London'), 'HH24:MI') as h
         from generate_series(0, 350, 14) d, available_slots($1, $2, current_date + 2 + d::int, current_date + 2 + d::int) s group by d`,
        [service, dentist],
      );
      expect(hours).toEqual([{ h: "09:00" }]);
    } finally {
      await pool.query("update clinic_settings set max_advance_days = 60");
    }
  });
});

describe("reschedule and cancel", () => {
  it("moves an appointment and frees the old time", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const [from, to] = [await at(3, "10:00"), await at(3, "15:00")];
    const a = await book({ service, dentist, start: from });
    await pool.query("select reschedule_appointment($1, null, $2)", [a.id, to]);
    await expect(book({ service, dentist, start: to })).rejects.toThrow("slot_taken");
    await expect(book({ service, dentist, start: from })).resolves.toBeTruthy();
  });

  it("can move by less than its own length", async () => {
    const service = await addService({ duration: 60 });
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    await expect(pool.query("select reschedule_appointment($1, null, $2)", [a.id, await at(3, "10:15")])).resolves.toBeTruthy();
  });

  it("lets only one of two people move to the same time, and the other keeps theirs", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    const b = await book({ service, dentist, start: await at(3, "11:00") });
    const target = await at(3, "14:00");
    const { won, errors } = await settle([a, b].map((x) => pool.query("select reschedule_appointment($1, null, $2)", [x.id, target])));
    expect(won).toHaveLength(1);
    expect(errors).toEqual(["slot_taken"]);
    const live = await rows("select starts_at from appointments where dentist_id = $1 and status = 'confirmed'", [dentist]);
    expect(live).toHaveLength(2);
  });

  it("asks for approval again when a service needs it", async () => {
    const service = await addService({ approval: true });
    const dentist = await addDentist(service);
    const a = await book({ service, dentist, start: await at(3, "10:00") });
    await pool.query("update appointments set status = 'confirmed' where id = $1", [a.id]);
    const moved = await one<{ status: string }>("select * from reschedule_appointment($1, null, $2)", [a.id, await at(4, "10:00")]);
    expect(moved.status).toBe("pending");
  });

  it("refuses changes after the cut-off", async () => {
    const service = await addService();
    const dentist = await addDentist(service);
    const { id } = await one<{ id: string }>(
      "insert into appointments (service_id, dentist_id, starts_at, patient_name, patient_email) values ($1, $2, now() + interval '90 minutes', 'Late', $3) returning id",
      [service, dentist, email()],
    );
    await expect(pool.query("select cancel_appointment($1)", [id])).rejects.toThrow("too_late");
    await expect(pool.query("select reschedule_appointment($1, null, $2)", [id, await at(3, "10:00")])).rejects.toThrow("too_late");
  });
});
