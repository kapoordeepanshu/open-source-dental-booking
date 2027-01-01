import { createHmac } from "node:crypto";
import { expect } from "@playwright/test";
import { bookUrl, db, fillPatient, freeTime, inbox, linkIn, newEmail, signIn, test } from "./helpers";
import { ids, settings } from "./settings";

test("the dashboard is closed to everyone but staff", async ({ page }) => {
  for (const path of ["/staff", "/staff/appointments", "/staff/settings", "/staff/team"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/staff\/login$/);
  }
  expect((await page.request.get(`/staff/free-times?service=${ids.checkup}&dentist=${ids.amara}&day=2030-01-01`, { maxRedirects: 0 })).status()).toBe(307);
  await page.getByLabel("Email").fill("nobody@clinic.example");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("don't match")).toBeVisible();
  await signIn(page, "stranger");
  await expect(page.getByText("isn't part of the clinic's team")).toBeVisible();
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/staff\/login$/);
});

test("staff answer a request and the patient hears about it", async ({ page }) => {
  const email = newEmail("request");
  const name = `Quinn Request ${Date.now()}`;
  await page.goto(bookUrl(ids.rootCanal, ids.tomasz, await freeTime(ids.rootCanal, ids.tomasz, 5)));
  await fillPatient(page, name, email);
  await page.getByRole("button", { name: "Request this appointment" }).click();
  await expect(page.getByRole("heading", { name: /Request sent/ })).toBeVisible();
  await inbox(email, /^Request received:/);

  await signIn(page, "staff");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto(`/staff/appointments?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Confirmed", { exact: true }).first()).toBeVisible();
  await inbox(email, /^Booked:/);
});

test("staff add, move and cancel an appointment, and cannot double book", async ({ page }) => {
  await signIn(page, "staff");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  const day = (await freeTime(ids.polish, ids.priya, 6)).slice(0, 10);
  const add = async (name: string, time: string) => {
    await page.goto(`/staff/appointments/new?day=${day}`);
    await page.getByLabel("Treatment").selectOption(ids.polish);
    await page.getByLabel("Time", { exact: true }).fill(time);
    await page.getByLabel("Patient's full name").fill(name);
    await page.getByLabel("Phone").fill("0117 496 0000");
    await page.getByRole("button", { name: "Add appointment" }).click();
  };
  // Outside working hours, so no other test is using it. Staff may do this.
  await add("Casey Caller", "20:00");
  await expect(page.getByRole("heading", { name: "Casey Caller" })).toBeVisible();
  await add("Dana Double", "20:15");
  await expect(page.getByText("already has an appointment that overlaps")).toBeVisible();
  await page.getByLabel("Time", { exact: true }).fill("20:30");
  await page.getByRole("button", { name: "Add appointment" }).click();
  await expect(page.getByRole("heading", { name: "Dana Double" })).toBeVisible();

  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.getByLabel("Time", { exact: true }).fill("21:00");
  await page.getByRole("button", { name: "Move and email the patient" }).click();
  await expect(page.getByText(/21:00 to 21:30/)).toBeVisible();
  await expect(page.getByText("Moved", { exact: true })).toBeVisible();

  await page.getByLabel("Note for the team").fill("Prefers the afternoon");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved.")).toBeVisible();

  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
});

test("only admins reach settings and the team, and an invited colleague can sign in", async ({ page, browser }) => {
  await signIn(page, "staff");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  for (const path of ["/staff/settings", "/staff/team"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/staff$/);
  }

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, "admin");
  await expect(admin.getByRole("heading", { name: "Today" })).toBeVisible();
  await admin.goto("/staff/team");
  const email = newEmail("colleague");
  await admin.getByLabel("Full name").fill("New Colleague");
  await admin.getByLabel("Email").fill(email);
  await admin.getByRole("button", { name: "Add and send a link" }).click();
  await expect(admin.getByText(`We've emailed ${email}`)).toBeVisible();
  await admin.reload();
  await admin.getByLabel("Full name").fill("New Colleague");
  await admin.getByLabel("Email").fill(email);
  await admin.getByRole("button", { name: "Add and send a link" }).click();
  await expect(admin.getByText("already has an account")).toBeVisible();

  const colleague = await (await browser.newContext()).newPage();
  const link = linkIn(await inbox(email, /^Join /), "/staff/set-password");
  await colleague.goto(link);
  await colleague.getByLabel("New password").fill("short");
  await colleague.getByRole("button", { name: /Save and open/ }).click();
  await expect(colleague.getByText("Use at least 10 characters.")).toBeVisible();
  await colleague.getByLabel("New password").fill("a-much-longer-password");
  await colleague.getByRole("button", { name: /Save and open/ }).click();
  await expect(colleague.getByRole("heading", { name: "Today" })).toBeVisible();

  const reuse = await (await browser.newContext()).newPage();
  await reuse.goto(link);
  await reuse.getByLabel("New password").fill("someone-elses-password");
  await reuse.getByRole("button", { name: /Save and open/ }).click();
  await expect(reuse.getByText("expired or was already used")).toBeVisible();

  await admin.reload();
  const row = admin.getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("button", { name: "Yes" }).click();
  await expect(row).toHaveCount(0);
  await colleague.goto("/staff");
  await expect(colleague).toHaveURL(/\/staff\/login$/);
});

test("a team member can choose a new password", async ({ page }) => {
  const email = newEmail("forgetful");
  const { data } = await db.auth.admin.createUser({ email, password: "the-old-password", email_confirm: true });
  await db.from("staff_members").insert({ user_id: data.user!.id, email, full_name: "Fay Forgetful", role: "staff" }).select();
  await page.goto("/staff/login");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page).toHaveURL(/forgot-password/);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText("a link is on its way")).toBeVisible();
  await page.goto(linkIn(await inbox(email, /new password/), "/staff/set-password"));
  await page.getByLabel("New password").fill("the-new-password");
  await page.getByRole("button", { name: /Save and open/ }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});

test("an admin sets up a treatment and a new dentist that patients can book", async ({ page }) => {
  const tag = Date.now();
  await signIn(page, "admin");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto("/staff/services");
  await page.getByText("Add a treatment").click();
  const form = page.locator("form").last();
  await form.getByLabel("Name").fill(`Night guard ${tag}`);
  await form.getByLabel(/^Price/).fill("95.50");
  await form.getByRole("button", { name: "Add treatment" }).click();
  await expect(page.getByText("Treatment added.")).toBeVisible();

  await page.goto("/staff/dentists");
  await page.getByLabel("Add a dentist or hygienist").fill(`Dr New ${tag}`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Dr New ${tag}` })).toBeVisible();
  await page.getByRole("checkbox", { name: `Night guard ${tag}` }).check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  for (const day of ["Monday", "Wednesday"]) await page.getByRole("button", { name: `on ${day}` }).click();
  await page.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("Hours saved.")).toBeVisible();

  await page.goto("/");
  await page.getByRole("radio", { name: new RegExp(`Night guard ${tag}`) }).check();
  await expect(page.getByText("£95.50")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Next free times/ })).toBeVisible();
  await db.from("services").update({ active: false }).eq("name", `Night guard ${tag}`).select();
  await db.from("dentists").update({ active: false }).eq("name", `Dr New ${tag}`).select();
});

test("the scheduler needs its secret", async ({ request }) => {
  expect((await request.get("/api/cron")).status()).toBe(401);
  expect((await request.get("/api/cron", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});

test("delivery reports from Resend show up, and forged ones don't", async ({ page }) => {
  const email = newEmail("delivery");
  await page.goto(bookUrl(ids.checkup, ids.tomasz, await freeTime(ids.checkup, ids.tomasz, 7)));
  await fillPatient(page, "Del Ivery", email);
  await page.getByRole("button", { name: "Book this appointment" }).click();
  await expect(page.getByRole("heading", { name: /You're booked in/ })).toBeVisible();
  const { id } = await inbox(email, /^Booked:/);
  const status = async () => (await db.from("email_outbox").select("status").eq("to_email", email).single()).data?.status;
  await expect.poll(status).toBe("sent");

  const send = (secret: string) => {
    const body = JSON.stringify({ type: "email.delivered", created_at: new Date().toISOString(), data: { email_id: id, to: [email] } });
    const [messageId, timestamp] = ["msg_1", String(Math.floor(Date.now() / 1000))];
    const signature = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${messageId}.${timestamp}.${body}`).digest("base64");
    return page.request.post("/api/webhooks/resend", { data: body, headers: { "content-type": "application/json", "svix-id": messageId, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } });
  };
  expect((await send("whsec_Zm9yZ2VkLXNlY3JldA==")).status()).toBe(401);
  expect(await status()).toBe("sent");
  expect((await send(settings.webhookSecret)).status()).toBe(200);
  await expect.poll(status).toBe("delivered");
});
