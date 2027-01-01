import type EmbeddedPostgres from "embedded-postgres";

export function startPostgres(options: { dir: string; port: number }): Promise<{
  server: EmbeddedPostgres;
  fresh: boolean;
  url: (database?: string) => string;
}>;
export function runSql(url: string, sql: string): Promise<void>;
export function loadProject(url: string, options: { seed: boolean }): Promise<void>;
