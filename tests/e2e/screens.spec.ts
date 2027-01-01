import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { db, signIn, test } from "./helpers";
import { ids } from "./settings";

// Every page, on a phone, a tablet and a wide screen: nothing may stick out
// sideways, and automated accessibility checks must pass.
async function check(page: Page, path: string) {
  await test.step(path, async () => {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(extra, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${path}: ${v.id} ${v.nodes.map((n) => n.target).join(" ; ")}`)).toEqual([]);
  });
}

test("patient pages", async ({ page }) => {
  for (const path of ["/", "/book", `/book?service=${ids.rootCanal}`, "/staff/login", "/staff/forgot-password", "/not-a-page"]) await check(page, path);
});

test("staff pages", async ({ page }) => {
  test.setTimeout(90_000);
  const { data } = await db.from("appointments").select("id, starts_at").eq("status", "confirmed").gt("starts_at", new Date().toISOString()).order("starts_at").limit(1).single();
  await signIn(page, "admin");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  for (const path of [
    `/staff?day=${data!.starts_at.slice(0, 10)}`, "/staff/appointments", "/staff/appointments?view=past", "/staff/appointments/new", `/staff/appointments/${data!.id}`,
    "/staff/waitlist", "/staff/reports", "/staff/more", "/staff/dentists", `/staff/dentists/${ids.amara}`, "/staff/services", "/staff/emails", "/staff/team", "/staff/settings",
  ]) await check(page, path);
});
