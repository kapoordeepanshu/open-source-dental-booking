import { expect, test } from "vitest";
import { addDays, clinicMoment, dayOf, isDay, minutesOf, showMinutes, showPrice, showTime } from "@/lib/time";

const london = { timezone: "Europe/London", currency: "GBP" };
const newYork = { timezone: "America/New_York", currency: "USD" };

test("a clinic time becomes the right moment in winter, in summer and around clock changes", () => {
  const cases = [
    ["2027-01-15", "09:00", "Europe/London", "2027-01-15T09:00:00.000Z"],
    ["2027-07-15", "09:00", "Europe/London", "2027-07-15T08:00:00.000Z"],
    ["2027-03-28", "09:00", "Europe/London", "2027-03-28T08:00:00.000Z"], // clocks go forward
    ["2027-10-31", "09:00", "Europe/London", "2027-10-31T09:00:00.000Z"], // clocks go back
    ["2027-03-14", "09:00", "America/New_York", "2027-03-14T13:00:00.000Z"],
    ["2027-07-15", "08:30", "Asia/Kolkata", "2027-07-15T03:00:00.000Z"],
    ["2027-07-15", "08:30", "Pacific/Auckland", "2027-07-14T20:30:00.000Z"],
  ] as const;
  for (const [day, time, zone, moment] of cases) {
    expect(clinicMoment(day, time, zone).toISOString(), `${day} ${time} ${zone}`).toBe(moment);
    expect(dayOf(moment, zone)).toBe(day);
    expect(minutesOf(moment, zone)).toBe(Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
  }
});

test("times and prices follow local custom", () => {
  expect(showTime("2027-01-15T09:30:00Z", london)).toBe("09:30");
  expect(showTime("2027-01-15T14:30:00Z", newYork)).toMatch(/^9:30\sAM$/);
  expect(showPrice(5500, london)).toBe("£55");
  expect(showPrice(5550, newYork)).toBe("$55.50");
  expect(showPrice(null, london)).toBe("Price on request");
  expect([showMinutes(45), showMinutes(60), showMinutes(90)]).toEqual(["45 min", "1 hr", "1 hr 30 min"]);
});

test("calendar dates", () => {
  expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
  expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  expect(isDay("2027-02-28")).toBe(true);
  for (const wrong of ["2027-13-01", "28/02/2027", "", null]) expect(isDay(wrong)).toBe(false);
});
