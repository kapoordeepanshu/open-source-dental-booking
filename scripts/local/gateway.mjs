// A small stand-in for the two Supabase services this app uses, for the local
// demo only: the REST API (PostgREST) and sign-in (Auth). It supports just the
// calls this app makes. Access rules are still enforced by PostgreSQL itself,
// because every request runs under the caller's database role.
// Never expose it to the internet. Production uses a real Supabase project.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import http from "node:http";
import pg from "pg";

export const DEMO_KEYS = {
  publishable: "sb_publishable_local_demo",
  secret: "sb_secret_local_demo",
};

const b64 = (value) => Buffer.from(value).toString("base64url");
const ident = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new HttpError(400, "bad_identifier", `Bad name: ${name}`);
  return `"${name}"`;
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}
function checkPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}

const OPERATORS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", like: "like", ilike: "ilike" };

// One PostgREST filter such as `eq.5`, `in.(a,b)`, `is.null` or `not.is.null`.
function condition(column, filter, params) {
  if (filter.startsWith("not.")) return `not (${condition(column, filter.slice(4), params)})`;
  const dot = filter.indexOf(".");
  const op = filter.slice(0, dot);
  const value = filter.slice(dot + 1);
  const col = ident(column);
  if (op === "is" && ["null", "true", "false"].includes(value)) return `${col} is ${value}`;
  if (op === "in") {
    const items = [...value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map((m) => m[1] ?? m[2]);
    if (items.length === 0) return "false";
    return `${col}::text in (${items.map((item) => `$${params.push(item)}`).join(",")})`;
  }
  if (!OPERATORS[op]) throw new HttpError(400, "bad_filter", `Unsupported filter: ${op}`);
  const isLike = op.endsWith("like");
  const param = `$${params.push(isLike ? value.replaceAll("*", "%") : value)}`;
  return `${col}${isLike ? "::text" : ""} ${OPERATORS[op]} ${param}`;
}

function splitOr(text) {
  return [...text.matchAll(/([a-z_]+)\.((?:not\.)?[a-z]+\.(?:"(?:[^"\\]|\\.)*"|\([^)]*\)|[^,]*))/g)].map((m) => [
    m[1],
    m[2].replace(/\."(.*)"$/s, (_, inner) => `.${inner.replace(/\\(.)/g, "$1")}`),
  ]);
}

function where(search, params) {
  const parts = [];
  for (const [key, value] of search) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(key)) continue;
    if (key === "or") {
      parts.push(`(${splitOr(value.slice(1, -1)).map(([c, f]) => condition(c, f, params)).join(" or ")})`);
    } else {
      parts.push(condition(key, value, params));
    }
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

const columns = (search) => {
  const select = search.get("select") ?? "*";
  return select === "*" ? "*" : select.split(",").map((c) => ident(c.trim())).join(", ");
};

export function startGateway({ databaseUrl, port, jwtSecret = randomBytes(32).toString("hex") }) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 12 });
  pool.on("error", () => {}); // idle connections drop when the demo stops
  const refreshTokens = new Map();
  const oneTimeTokens = new Map();

  const sign = (claims) => {
    const body = `${b64(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`;
    return `${body}.${createHmac("sha256", jwtSecret).update(body).digest("base64url")}`;
  };
  const verify = (token) => {
    const [head, body, signature] = (token ?? "").split(".");
    const expected = createHmac("sha256", jwtSecret).update(`${head}.${body}`).digest("base64url");
    if (!signature || signature !== expected) return null;
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    return claims.exp > Date.now() / 1000 ? claims : null;
  };

  const userJson = (u) => ({
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
    created_at: u.created_at, app_metadata: {}, user_metadata: {}, identities: [],
  });
  const session = (u) => {
    const now = Math.floor(Date.now() / 1000);
    const refresh = randomBytes(24).toString("hex");
    refreshTokens.set(refresh, u.id);
    return {
      access_token: sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, session_id: refresh.slice(0, 16) }),
      token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: userJson(u),
    };
  };
  const findUser = async (column, value) =>
    (await pool.query(`select * from auth.users where ${ident(column)} = $1`, [value])).rows[0];

  function caller(req) {
    const apikey = req.headers.apikey;
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer /i, "");
    if (apikey !== DEMO_KEYS.publishable && apikey !== DEMO_KEYS.secret) throw new HttpError(401, "no_key", "Invalid API key");
    if (bearer && bearer !== apikey) {
      const claims = verify(bearer);
      if (!claims) throw new HttpError(401, "PGRST301", "JWT expired or invalid");
      return { role: "authenticated", claims };
    }
    return apikey === DEMO_KEYS.secret
      ? { role: "service_role", claims: { role: "service_role" } }
      : { role: "anon", claims: { role: "anon" } };
  }

  async function asCaller({ role, claims }, work) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await client.query(`set local role ${ident(role)}`);
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  async function rest(req, url, body) {
    const who = caller(req);
    const target = url.pathname.replace("/rest/v1/", "");
    const prefer = req.headers.prefer ?? "";
    const wantsObject = (req.headers.accept ?? "").includes("vnd.pgrst.object");

    if (target.startsWith("rpc/")) {
      const name = target.slice(4);
      const info = (await pool.query(
        `select p.proretset as many, t.typtype as kind, t.typname as type,
           (select json_object_agg(n, format_type(ty, null)) from unnest(p.proargnames, p.proargtypes::oid[]) as a(n, ty) where ty is not null) as args
         from pg_proc p join pg_type t on t.oid = p.prorettype
         where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name])).rows[0];
      if (!info) throw new HttpError(404, "PGRST202", `No function ${name}`);
      const params = [];
      const args = Object.entries(body ?? {}).map(([key, value]) => {
        const type = info.args?.[key];
        if (!type) throw new HttpError(404, "PGRST202", `No argument ${key}`);
        params.push(type.startsWith("json") ? JSON.stringify(value) : value);
        return `${ident(key)} => $${params.length}::${type}`;
      });
      const call = `public.${ident(name)}(${args.join(", ")})`;
      return asCaller(who, async (db) => {
        if (info.many) return { data: (await db.query(`select coalesce(json_agg(t), '[]') as r from ${call} t`, params)).rows[0].r };
        if (info.type === "void") { await db.query(`select ${call}`, params); return { data: null, status: 204 }; }
        return { data: (await db.query(`select to_json(t) as r from (select ${call} as t) q`, params)).rows[0].r };
      });
    }

    const table = `public.${ident(target)}`;
    const returning = prefer.includes("return=representation");
    return asCaller(who, async (db) => {
      const params = [];
      let rows;
      let count;
      if (req.method === "GET" || req.method === "HEAD") {
        const filter = where(url.searchParams, params);
        if (prefer.includes("count=exact")) {
          count = Number((await db.query(`select count(*) from ${table}${filter}`, params)).rows[0].count);
        }
        const order = (url.searchParams.get("order") ?? "").split(",").filter(Boolean).map((part) => {
          const [column, direction, nulls] = part.split(".");
          return `${ident(column)}${direction === "desc" ? " desc" : ""}${nulls === "nullslast" ? " nulls last" : ""}`;
        });
        const limit = url.searchParams.has("limit") ? ` limit ${Number(url.searchParams.get("limit"))}` : "";
        const offset = url.searchParams.has("offset") ? ` offset ${Number(url.searchParams.get("offset"))}` : "";
        rows = (await db.query(
          `select coalesce(json_agg(t), '[]') as r from (select ${columns(url.searchParams)} from ${table}${filter}${order.length ? ` order by ${order.join(", ")}` : ""}${limit}${offset}) t`, params)).rows[0].r;
      } else {
        let sql;
        if (req.method === "POST") {
          const list = Array.isArray(body) ? body : [body];
          const names = [...new Set(list.flatMap(Object.keys))];
          params.push(JSON.stringify(list));
          sql = `insert into ${table} (${names.map(ident)}) select ${names.map(ident)} from json_populate_recordset(null::${table}, $1)`;
        } else if (req.method === "PATCH") {
          params.push(JSON.stringify(body));
          const names = Object.keys(body).map(ident);
          const filter = where(url.searchParams, params);
          sql = `update ${table} set ${names.map((n) => `${n} = (select ${n} from json_populate_record(null::${table}, $1))`).join(", ")}${filter}`;
        } else if (req.method === "DELETE") {
          sql = `delete from ${table}${where(url.searchParams, params)}`;
        } else {
          throw new HttpError(405, "method", "Method not allowed");
        }
        if (!returning) {
          await db.query(sql, params);
          return { data: null, status: req.method === "POST" ? 201 : 204 };
        }
        const result = await db.query(`${sql} returning ${columns(url.searchParams)}`, params);
        rows = result.rows;
      }
      if (wantsObject) {
        if (rows.length !== 1) throw new HttpError(406, "PGRST116", `The result contains ${rows.length} rows`);
        return { data: rows[0], count };
      }
      return { data: rows, count };
    });
  }

  async function auth(req, url, body) {
    const route = `${req.method} ${url.pathname.replace("/auth/v1", "")}`;
    const fail = (status, code, message) => { throw new HttpError(status, code, message); };
    const signedIn = async () => {
      const claims = verify((req.headers.authorization ?? "").replace(/^Bearer /i, ""));
      const user = claims && (await findUser("id", claims.sub));
      return user ?? fail(403, "bad_jwt", "Invalid session");
    };
    if (route === "POST /token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const id = refreshTokens.get(body.refresh_token) ?? fail(400, "refresh_token_not_found", "Invalid refresh token");
        return { data: session(await findUser("id", id)) };
      }
      const user = await findUser("email", body.email.toLowerCase());
      if (!user || !checkPassword(body.password, user.encrypted_password)) fail(400, "invalid_credentials", "Invalid login credentials");
      return { data: session(user) };
    }
    if (route === "GET /user") return { data: userJson(await signedIn()) };
    if (route === "PUT /user") {
      const user = await signedIn();
      if (body.password.length < 6) fail(422, "weak_password", "Password is too short");
      await pool.query("update auth.users set encrypted_password = $1 where id = $2", [hashPassword(body.password), user.id]);
      return { data: userJson(user) };
    }
    if (route === "POST /logout") return { data: null, status: 204 };
    if (route === "GET /.well-known/jwks.json") return { data: { keys: [] } };
    if (route === "POST /verify") {
      const found = oneTimeTokens.get(body.token_hash);
      if (!found || found.type !== body.type || found.expires < Date.now()) fail(403, "otp_expired", "Link is invalid or has expired");
      oneTimeTokens.delete(body.token_hash);
      return { data: session(await findUser("id", found.userId)) };
    }

    if (url.pathname.startsWith("/auth/v1/admin/")) {
      if (req.headers.apikey !== DEMO_KEYS.secret) fail(403, "not_admin", "Secret key required");
      const create = async (email, password) => {
        if (await findUser("email", email.toLowerCase())) fail(422, "email_exists", "A user with this email address has already been registered");
        return (await pool.query("insert into auth.users (email, encrypted_password) values ($1, $2) returning *",
          [email.toLowerCase(), password ? hashPassword(password) : null])).rows[0];
      };
      if (route === "POST /admin/users") return { data: userJson(await create(body.email, body.password)) };
      if (route.startsWith("GET /admin/users/")) {
        return { data: userJson((await findUser("id", url.pathname.split("/").pop())) ?? fail(404, "user_not_found", "User not found")) };
      }
      if (route.startsWith("DELETE /admin/users/")) {
        await pool.query("delete from auth.users where id = $1", [url.pathname.split("/").pop()]);
        return { data: {} };
      }
      if (route === "POST /admin/generate_link") {
        const user = body.type === "invite" ? await create(body.email) : await findUser("email", body.email.toLowerCase());
        if (!user) fail(404, "user_not_found", "User not found");
        const hash = randomBytes(28).toString("hex");
        oneTimeTokens.set(hash, { type: body.type, userId: user.id, expires: Date.now() + 3600_000 });
        return { data: { ...userJson(user), action_link: "", email_otp: "", hashed_token: hash, redirect_to: "", verification_type: body.type } };
      }
    }
    return fail(404, "not_found", `The local demo does not support ${route}`);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const isRest = url.pathname.startsWith("/rest/v1/");
    try {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
      const { data, status = 200, count } = isRest ? await rest(req, url, body) : await auth(req, url, body);
      const headers = { "content-type": "application/json" };
      if (count !== undefined) headers["content-range"] = `*/${count}`;
      res.writeHead(status, headers);
      res.end(status === 204 || req.method === "HEAD" ? undefined : JSON.stringify(data));
    } catch (error) {
      const status = error.status ?? (error.code === "42501" ? 403 : error.code?.startsWith("23") ? 409 : 400);
      res.writeHead(status, { "content-type": "application/json", "x-sb-error-code": error.code ?? "" });
      res.end(JSON.stringify(isRest
        ? { code: error.code ?? "", message: error.message, details: error.detail ?? null, hint: null }
        : { code: status, error_code: error.code, msg: error.message }));
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({ url: `http://127.0.0.1:${port}`, close: async () => { server.close(); await pool.end(); } }));
  });
}
