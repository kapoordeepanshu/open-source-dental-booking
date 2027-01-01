import { expect, type Page, test as base } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { people, settings } from "./settings";

export const db = createClient(settings.supabaseUrl, settings.secretKey, { auth: { persistSession: false } });

/** Each test comes from its own address, so the rate limits don't add up across tests. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ "x-real-ip": `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 256)).join(".")}` });
  },
});

let counter = 0;
export const newEmail = (name: string) => `${name}-${Date.now()}-${process.pid}-${++counter}@patients.example`;

export async function signIn(page: Page, who: keyof typeof people) {
  await page.goto("/staff/login");
  await page.getByLabel("Email").fill(people[who].email);
  await page.getByLabel("Password", { exact: true }).fill(people[who].password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** A free time at least `weeks` weeks ahead, picked at random so parallel tests rarely meet. */
export async function freeTime(service: string, dentist: string, weeks = 1) {
  const from = new Date(Date.now() + weeks * 7 * 86_400_000).toISOString().slice(0, 10);
  const response = await fetch(`${settings.baseUrl}/api/slots?${new URLSearchParams({ service, dentist, from })}`);
  const slots = (await response.json()) as { starts_at: string }[];
  expect(slots.length).toBeGreaterThan(0);
  return slots[Math.floor(Math.random() * slots.length)].starts_at;
}

export const bookUrl = (service: string, dentist: string, start: string) => `/book?${new URLSearchParams({ service, dentist, start })}`;

export async function fillPatient(page: Page, name: string, email: string, button: RegExp = /this appointment$/) {
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: button }) });
  await form.getByLabel("Full name").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Phone").fill("07700 900123");
}

type Sent = { id: string; to: string; subject: string; text: string };

/** Waits for an email and returns it. */
export async function inbox(to: string, subject: RegExp) {
  let found: Sent | undefined;
  await expect
    .poll(async () => {
      const all = (await (await fetch(settings.resendUrl)).json()) as Sent[];
      found = all.find((e) => e.to === to && subject.test(e.subject));
      return Boolean(found);
    }, { message: `email to ${to} matching ${subject}`, timeout: 15_000 })
    .toBe(true);
  return found!;
}

export const linkIn = (email: Sent, part: string) => {
  const url = email.text.split(/\s+/).find((word) => word.startsWith("http") && word.includes(part));
  expect(url, `${part} link in "${email.subject}"`).toBeTruthy();
  return url!;
};
