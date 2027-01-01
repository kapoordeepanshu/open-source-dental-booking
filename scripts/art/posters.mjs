// Draws the still pictures in public/teeth with the same code as the live 3D
// scene. Run it after changing src/lib/mouth.ts or the teeth:
//   node scripts/art/posters.mjs
import { writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const root = path.resolve(import.meta.dirname, "../..");
const server = await createServer({ root, configFile: false, logLevel: "error", server: { port: 3590 }, resolve: { alias: { "@": path.join(root, "src") } }, optimizeDeps: { entries: ["scripts/art/posters.html"] } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] });
const page = await browser.newPage();
page.on("pageerror", (error) => console.error(error.message));
await page.goto("http://localhost:3590/scripts/art/posters.html");
await page.waitForFunction("window.poster");
for (const [area, width, height] of [["tooth", 1000, 1000], ["all", 1000, 820], ["front", 1000, 820], ["back", 1000, 820], ["wisdom", 1000, 820], ["single", 1000, 820]]) {
  const url = await page.evaluate(([a, w, h]) => window.poster(a, w, h), [area, width, height]);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(path.join(root, `public/teeth/${area}.webp`), bytes);
  console.log(`${area}.webp`, Math.round(bytes.length / 1024), "KB");
}
await browser.close();
await server.close();
