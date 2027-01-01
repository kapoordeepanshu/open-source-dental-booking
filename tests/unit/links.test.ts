import { expect, test } from "vitest";
import { appointmentUrl, readSignedId, signId } from "@/lib/links";

const id = "3f2b8c1e-7a4d-4e6b-9c0a-1d2e3f4a5b6c";

test("a signed link gives back its id", () => {
  expect(readSignedId("appointment", signId("appointment", id))).toBe(id);
  expect(appointmentUrl(id)).toBe(`https://book.clinic.example/appointment/${signId("appointment", id)}`);
});

test("a link only works for its own purpose", () => {
  expect(readSignedId("offer", signId("appointment", id))).toBeNull();
  expect(readSignedId("waitlist", signId("offer", id))).toBeNull();
});

test("any change to a link breaks it", () => {
  const bytes = Buffer.from(signId("appointment", id), "base64url");
  for (let i = 0; i < bytes.length; i++) {
    const changed = Buffer.from(bytes);
    changed[i] ^= 1;
    expect(readSignedId("appointment", changed.toString("base64url"))).toBeNull();
  }
  for (const junk of ["", id, "x".repeat(46), `${signId("appointment", id)}AA`]) expect(readSignedId("appointment", junk)).toBeNull();
});
