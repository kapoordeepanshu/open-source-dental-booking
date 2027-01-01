// Starts a real PostgreSQL server from npm (no Docker) and loads the project's
// migrations into it. Used by `npm run demo` and the database tests.
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// The parts of a Supabase database that the migrations rely on.
const SUPABASE_BASE = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
      create role anon nologin noinherit;
      create role authenticated nologin noinherit;
      create role service_role nologin noinherit bypassrls;
    end if;
  end $$;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    encrypted_password text,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Supabase has long granted everything on new objects by default. Doing the
  -- same here proves the migrations take those rights away again.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function startPostgres({ dir, port }) {
  const fresh = !existsSync(path.join(dir, "PG_VERSION"));
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: () => {},
  });
  if (fresh) await server.initialise();
  await server.start();
  return { server, fresh, url: (db = "postgres") => `postgresql://postgres:postgres@127.0.0.1:${port}/${db}` };
}

export async function runSql(url, sql) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export async function loadProject(url, { seed }) {
  await runSql(url, SUPABASE_BASE);
  const dir = path.join(root, "supabase/migrations");
  for (const file of readdirSync(dir).sort()) {
    await runSql(url, readFileSync(path.join(dir, file), "utf8"));
  }
  if (seed) await runSql(url, readFileSync(path.join(root, "supabase/seed.sql"), "utf8"));
}
