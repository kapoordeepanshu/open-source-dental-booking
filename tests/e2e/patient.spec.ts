import { expect } from "@playwright/test";
import { bookUrl, db, fillPatient, freeTime, inbox, linkIn, newEmail, test } from "./helpers";
import { ids } from "./settings";

test("a patient books, moves and cancels without an account", async ({ page }) => {
  const email = newEmail("full-journey");
  await page.goto("/");
  await page.getByRole("radio", { name: /White filling/ }).check();
  await page.getByRole("link", { name: "See all times" }).click();
  await expect(page.getByLabel("Treatment", { exact: true })).toHaveValue(ids.filling);
  await page.getByRole("button", { name: "Later week" }).click();
  await page.getByRole("group", { name: /Morning|Afternoon|Evening/ }).first().getByRole("button").first().click();

  const details = page.getByRole("region", { name: "Your details" });
  await page.getByRole("button", { name: "Book this appointment" }).click();
  await expect(page.getByText("Enter your full name")).toBeVisible();
  await details.getByLabel("Full name").fill("Robin Journey");
  await page.getByRole("button", { name: "Book this appointment" }).click();
  await expect(page.getByText("Enter an email address such as")).toBeVisible();
  await expect(details.getByLabel("Full name")).toHaveValue("Robin Journey"); // nothing typed is lost
  await fillPatient(page, "Robin Journey", email);
  await page.getByRole("button", { name: "Book this appointment" }).click();
  await expect(page.getByRole("heading", { name: "You're booked in, Robin" })).toBeVisible();

  const confirmation = await inbox(email, /^Booked:/);
  await page.goto(linkIn(confirmation, "/appointment/"));
  const calendar = await page.request.get(`${page.url()}/calendar`);
  expect(await calendar.text()).toContain("BEGIN:VEVENT");
  await page.getByRole("button", { name: "Yes, I'll be there" }).click();
  await expect(page.getByText("Thanks, we'll see you then.")).toBeVisible();

  await page.getByRole("button", { name: "Choose a different time" }).click();
  await page.getByRole("button", { name: "Later week" }).click();
  await page.getByRole("group", { name: /Morning|Afternoon|Evening/ }).first().getByRole("button").last().click();
  await page.getByRole("button", { name: /^Move to/ }).click();
  await expect(page.getByText("Your appointment has moved.")).toBeVisible();
  await inbox(email, /^New time:/);

  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This appointment is cancelled" })).toBeVisible();
  await inbox(email, /^Cancelled:/);
});

test("two people choose the same time, and only the first gets it", async ({ page, browser }) => {
  const start = await freeTime(ids.checkup, ids.amara, 3);
  const other = await (await browser.newContext()).newPage();
  for (const p of [page, other]) await p.goto(bookUrl(ids.checkup, ids.amara, start));
  await fillPatient(page, "First Person", newEmail("first"));
  await fillPatient(other, "Second Person", newEmail("second"));
  await page.getByRole("button", { name: "Book this appointment" }).click();
  await expect(page.getByRole("heading", { name: /You're booked in/ })).toBeVisible();
  await other.getByRole("button", { name: "Book this appointment" }).click();
  await expect(other.getByText("Someone has just taken that time.")).toBeVisible();
  await expect(other.getByText("Choose a time first.")).toBeVisible();
});

test("pressing the button twice books once", async ({ page }) => {
  const email = newEmail("twice");
  await page.goto(bookUrl(ids.polish, ids.priya, await freeTime(ids.polish, ids.priya, 2)));
  await fillPatient(page, "Double Click", email);
  await page.getByRole("button", { name: "Book this appointment" }).dblclick();
  await expect(page.getByRole("heading", { name: /You're booked in/ })).toBeVisible();
  const { data } = await db.from("appointments").select("id").eq("patient_email", email);
  expect(data).toHaveLength(1);
});

test("a cancelled time goes to the first person on the waitlist who claims it", async ({ page }) => {
  const start = await freeTime(ids.wisdom, ids.tomasz, 4);
  const day = start.slice(0, 10);
  const holder = newEmail("holder");
  await page.goto(bookUrl(ids.wisdom, ids.tomasz, start));
  await fillPatient(page, "Hal Holder", holder);
  await page.getByRole("button", { name: "Request this appointment" }).click();
  await expect(page.getByRole("heading", { name: /Request sent/ })).toBeVisible();
  const manage = page.url();

  const waiting = [newEmail("wait-a"), newEmail("wait-b")];
  for (const email of waiting) {
    await page.goto(`/book?service=${ids.wisdom}&dentist=${ids.tomasz}`);
    await page.getByText("No time that suits you?").click();
    await page.getByLabel("From").fill(day);
    await page.getByLabel("Until").fill(day);
    await fillPatient(page, "Wren Waiting", email, /Join the waitlist/);
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByText("You're on the waitlist.")).toBeVisible();
  }

  await page.goto(manage);
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This appointment is cancelled" })).toBeVisible();

  const [first, second] = await Promise.all(waiting.map(async (email) => linkIn(await inbox(email, /^A time has opened up/), "/offer/")));
  await page.goto(first);
  await page.getByRole("button", { name: "Claim this time" }).click();
  await expect(page.getByRole("heading", { name: /Request sent, Wren/ })).toBeVisible();
  await page.goto(second);
  await expect(page.getByRole("heading", { name: "This time has gone" })).toBeVisible();
  await page.goto(first);
  await expect(page.getByRole("heading", { name: "You claimed this time" })).toBeVisible();
});

test("a private link that was changed shows nothing", async ({ page }) => {
  const { data } = await db.from("appointments").select("id").limit(1).single();
  const guess = Buffer.concat([Buffer.from(data!.id.replaceAll("-", ""), "hex"), Buffer.alloc(18, 7)]).toString("base64url");
  for (const path of [`/appointment/${guess}`, `/offer/${guess}`, `/waitlist/${guess}`, `/appointment/${data!.id}`]) {
    expect((await page.goto(path))!.status()).toBe(404);
  }
  expect((await page.request.get(`/appointment/${guess}/calendar`)).status()).toBe(404);
});
