import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// A private link is the record's id plus a signature, so nothing that opens an
// appointment is ever stored in the database.
type Purpose = "appointment" | "offer" | "waitlist";

const signature = (purpose: Purpose, id: string) =>
  createHmac("sha256", env().LINK_SECRET).update(`${purpose}:${id}`).digest().subarray(0, 18);

export function signId(purpose: Purpose, id: string) {
  const bytes = Buffer.from(id.replaceAll("-", ""), "hex");
  return Buffer.concat([bytes, signature(purpose, id)]).toString("base64url");
}

/** Returns the id, or null if the link was changed or made for something else. */
export function readSignedId(purpose: Purpose, token: string): string | null {
  const bytes = Buffer.from(token, "base64url");
  if (bytes.length !== 34) return null;
  const id = bytes.subarray(0, 16).toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return timingSafeEqual(bytes.subarray(16), signature(purpose, id)) ? id : null;
}

export const appointmentUrl = (id: string) => `${env().APP_URL}/appointment/${signId("appointment", id)}`;
export const offerUrl = (id: string) => `${env().APP_URL}/offer/${signId("offer", id)}`;
export const leaveWaitlistUrl = (id: string) => `${env().APP_URL}/waitlist/${signId("waitlist", id)}`;

/** For rate limiting without storing anyone's IP address. */
export const fingerprint = (value: string) =>
  createHmac("sha256", env().LINK_SECRET).update(`ip:${value}`).digest("base64url").slice(0, 22);
