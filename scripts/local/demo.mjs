// npm run demo: the whole app on your computer, with made-up data.
// No Docker, no Supabase account and no email account needed.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { DEMO_KEYS, startGateway } from "./gateway.mjs";
import { loadProject, startPostgres } from "./postgres.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const home = path.join(root, process.env.DEMO_DIR ?? ".demo");
const port = Number(process.env.PORT ?? 3000);
// --production builds the app first and serves the optimised version.
const production = process.argv.includes("--production");
if (process.argv.includes("--reset")) rmSync(home, { recursive: true, force: true });
mkdirSync(home, { recursive: true });

const secretFile = path.join(home, "secrets.json");
if (!existsSync(secretFile)) {
  writeFileSync(secretFile, JSON.stringify({ link: randomBytes(32).toString("hex"), cron: randomBytes(32).toString("hex"), jwt: randomBytes(32).toString("hex") }));
}
const secrets = JSON.parse(readFileSync(secretFile, "utf8"));

console.log("Starting the demo database...");
const { server, fresh, url } = await startPostgres({ dir: path.join(home, "postgres"), port: port + 2 });
if (fresh) await loadProject(url(), { seed: true });
const gateway = await startGateway({ databaseUrl: url(), port: port + 1, jwtSecret: secrets.jwt });

const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: gateway.url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: DEMO_KEYS.publishable,
  SUPABASE_SECRET_KEY: DEMO_KEYS.secret,
  APP_URL: `http://localhost:${port}`,
  LINK_SECRET: secrets.link,
  CRON_SECRET: secrets.cron,
  // The demo never sends real email. Read the messages under Staff > Emails.
  RESEND_API_KEY: process.env.DEMO_RESEND_API_KEY ?? "",
  EMAIL_FROM: process.env.DEMO_EMAIL_FROM ?? "",
};

const DEMO_LOGIN = { email: "admin@demo.example", password: "demo-password" };
if (fresh) {
  const response = await fetch(`${gateway.url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: DEMO_KEYS.secret, "content-type": "application/json" },
    body: JSON.stringify(DEMO_LOGIN),
  });
  const user = await response.json();
  await fetch(`${gateway.url}/rest/v1/staff_members`, {
    method: "POST",
    headers: { apikey: DEMO_KEYS.secret, "content-type": "application/json" },
    body: JSON.stringify({ user_id: user.id, email: DEMO_LOGIN.email, full_name: "Demo Admin", role: "admin" }),
  });
}

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
if (production && spawnSync(process.execPath, [next, "build"], { cwd: root, env, stdio: "inherit" }).status !== 0) {
  await gateway.close();
  await server.stop();
  process.exit(1);
}
const app = spawn(process.execPath, [next, production ? "start" : "dev", "--port", String(port), "--hostname", "localhost"], { cwd: root, env, stdio: "inherit" });

// What a scheduler does on a real site: reminders and retries, every minute.
const timer = setInterval(() => {
  fetch(`${env.APP_URL}/api/cron`, { headers: { authorization: `Bearer ${secrets.cron}` } }).catch(() => {});
}, 60_000);

console.log(`
  Patients:  http://localhost:${port}
  Staff:     http://localhost:${port}/staff
             ${DEMO_LOGIN.email} / ${DEMO_LOGIN.password}

  Press Ctrl+C to stop. Start again with "npm run demo -- --reset" for fresh data.
`);

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  app.kill();
  await gateway.close();
  await server.stop();
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
app.on("exit", (code) => stop(code ?? 0));
