// Edge Function: admin-users
// Lets a logged-in Admin create, update, disable and delete portal accounts.
// Creating logins needs the secret key, which must never reach the browser,
// so it lives only here. Every request is checked: the caller must be an
// active Admin in public.profiles.
//
// Actions (POST JSON):
//   { action: "create", user: {full_name, role, email?, username?, password, student_code?, batch_ids?} }
//   { action: "bulk_create", users: [ ...same shape... ] }
//   { action: "update", id, changes: {full_name?, role?, is_active?, student_code?, username?, email?} }
//   { action: "set_password", id, password }
//   { action: "delete", id }

import { createClient } from "npm:@supabase/supabase-js@2";

// Students without an email log in with a username. Behind the scenes the
// username becomes <username>@<this domain>. No mail is ever sent there.
// Keep this the same as USERNAME_EMAIL_DOMAIN in js/config.js.
const USERNAME_EMAIL_DOMAIN = Deno.env.get("USERNAME_EMAIL_DOMAIN") ?? "students.example.com";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const parsed = JSON.parse(keys);
      if (parsed.default) return parsed.default;
    } catch (_) { /* fall through */ }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

const ROLES = ["admin", "teacher", "student"];
// Supabase Auth itself refuses passwords shorter than 6 characters.
const MIN_PASSWORD = 6;
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

type NewUser = {
  full_name: string;
  role?: string;
  email?: string;
  username?: string;
  password: string;
  student_code?: string;
  batch_ids?: string[];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });

  // Who is calling?
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Not logged in" }, 401);
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "Not logged in" }, 401);
  const callerId = who.user.id;
  const { data: caller } = await admin.from("profiles").select("role, is_active").eq("id", callerId).single();
  if (!caller || caller.role !== "admin" || !caller.is_active) return json({ error: "Only admins can manage accounts" }, 403);

  let body: any;
  try {
    body = await req.json();
  } catch (_) {
    return json({ error: "Bad JSON" }, 400);
  }

  async function createOne(u: NewUser) {
    const full_name = (u.full_name ?? "").trim();
    const role = (u.role ?? "student").toLowerCase();
    const username = (u.username ?? "").trim().toLowerCase() || null;
    let email = (u.email ?? "").trim().toLowerCase() || null;
    if (!full_name) throw new Error("Name is required");
    if (!ROLES.includes(role)) throw new Error(`Unknown role "${u.role}"`);
    if (!u.password || u.password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters`);
    if (username && !USERNAME_RE.test(username)) throw new Error(`Username "${username}" may only use a-z, 0-9, dot, dash, underscore (3-40 chars)`);
    if (!email && !username) throw new Error("Give an email or a username");
    if (!email) email = `${username}@${USERNAME_EMAIL_DOMAIN}`;

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: u.password,
      email_confirm: true,
      user_metadata: { full_name },
      app_metadata: { role, username },
    });
    if (error) throw new Error(error.message);
    const id = data.user.id;

    // The database trigger made the profile; fill in the rest.
    const { error: pErr } = await admin.from("profiles").update({
      role, full_name, username, email, student_code: u.student_code?.trim() || null,
    }).eq("id", id);
    if (pErr) throw new Error(pErr.message);

    if (u.batch_ids?.length) {
      const table = role === "teacher" ? "batch_teachers" : "batch_students";
      const col = role === "teacher" ? "teacher_id" : "student_id";
      const rows = u.batch_ids.map((b) => ({ batch_id: b, [col]: id }));
      const { error: bErr } = await admin.from(table).upsert(rows);
      if (bErr) throw new Error(bErr.message);
    }
    return { id, email, username, full_name, role };
  }

  try {
    switch (body.action) {
      case "create":
        return json({ user: await createOne(body.user) });

      case "bulk_create": {
        const users: NewUser[] = Array.isArray(body.users) ? body.users : [];
        if (users.length > 300) return json({ error: "At most 300 accounts at a time" }, 400);
        const results = [];
        for (const u of users) {
          try {
            results.push({ ok: true, ...(await createOne(u)) });
          } catch (e) {
            results.push({ ok: false, full_name: u.full_name, username: u.username, email: u.email, error: (e as Error).message });
          }
        }
        return json({ results });
      }

      case "update": {
        const id: string = body.id;
        const c = body.changes ?? {};
        if (!id) return json({ error: "Missing id" }, 400);
        if (id === callerId && (c.role && c.role !== "admin" || c.is_active === false)) {
          return json({ error: "You cannot remove your own admin access" }, 400);
        }
        const patch: Record<string, unknown> = {};
        if (c.full_name !== undefined) patch.full_name = String(c.full_name).trim();
        if (c.student_code !== undefined) patch.student_code = String(c.student_code).trim() || null;
        if (c.role !== undefined) {
          if (!ROLES.includes(c.role)) return json({ error: "Unknown role" }, 400);
          patch.role = c.role;
        }
        if (c.is_active !== undefined) patch.is_active = !!c.is_active;

        const authPatch: Record<string, unknown> = {};
        if (c.role !== undefined) authPatch.app_metadata = { role: c.role };
        if (c.full_name !== undefined) authPatch.user_metadata = { full_name: patch.full_name };
        if (c.is_active !== undefined) authPatch.ban_duration = c.is_active ? "none" : "876000h";
        if (c.email || c.username) {
          const username = c.username ? String(c.username).trim().toLowerCase() : undefined;
          if (username && !USERNAME_RE.test(username)) return json({ error: "Invalid username" }, 400);
          const email = c.email ? String(c.email).trim().toLowerCase() : `${username}@${USERNAME_EMAIL_DOMAIN}`;
          authPatch.email = email;
          authPatch.email_confirm = true;
          patch.email = email;
          if (username) {
            patch.username = username;
            authPatch.app_metadata = { ...(authPatch.app_metadata as object ?? {}), username };
          }
        }
        if (Object.keys(authPatch).length) {
          const { error } = await admin.auth.admin.updateUserById(id, authPatch);
          if (error) throw new Error(error.message);
        }
        if (Object.keys(patch).length) {
          const { error } = await admin.from("profiles").update(patch).eq("id", id);
          if (error) throw new Error(error.message);
        }
        return json({ ok: true });
      }

      case "set_password": {
        if (!body.id || !body.password || String(body.password).length < MIN_PASSWORD) {
          return json({ error: `Password must be at least ${MIN_PASSWORD} characters` }, 400);
        }
        const { error } = await admin.auth.admin.updateUserById(body.id, { password: String(body.password) });
        if (error) throw new Error(error.message);
        return json({ ok: true });
      }

      case "delete": {
        if (!body.id) return json({ error: "Missing id" }, 400);
        if (body.id === callerId) return json({ error: "You cannot delete your own account" }, 400);
        const { error } = await admin.auth.admin.deleteUser(body.id);
        if (error) throw new Error(error.message);
        return json({ ok: true });
      }

      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
