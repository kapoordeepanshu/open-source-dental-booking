import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";
import { loadProject, startPostgres } from "../../scripts/local/postgres.mjs";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

// Uses TEST_DATABASE_URL when it is set (CI points it at a real Supabase
// stack). Otherwise starts a throwaway PostgreSQL server.
export default async function setup(project: TestProject) {
  if (process.env.TEST_DATABASE_URL) {
    project.provide("databaseUrl", process.env.TEST_DATABASE_URL);
    return;
  }
  const dir = mkdtempSync(path.join(tmpdir(), "dental-booking-test-"));
  const { server, url } = await startPostgres({ dir, port: 54390 });
  await loadProject(url(), { seed: false });
  project.provide("databaseUrl", url());
  return async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}
