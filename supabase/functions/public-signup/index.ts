// Edge Function: public-signup
// Lets a visitor make their own account, as a student or as a teacher. Everything that matters is
// decided here, with the secret key, so the browser cannot skip a step:
//   1. Cloudflare Turnstile captcha must pass (TURNSTILE_SECRET_KEY secret).
//   2. Rate limits and the on/off switch (portal_settings 'signup', checked
//      by public.signup_check in the database).
//   3. The account never gets staff rights (app_metadata.role is always
//      student). Someone who signs up as a teacher is only marked so in their
//      profile (kind = teacher): own progress and the question paper maker.
//   4. The database puts them in the General class for their level, or, with a
//      join code, files a request the admin must approve. Never straight into BW.
//
// Deploy with "Verify JWT" OFF (visitors are not logged in). Supabase's own
// "Allow new users to sign up" setting stays OFF: this function uses the
// admin API, which works with it off.
//
// POST JSON: { account?: "student" | "teacher", full_name, username, password, level?, join_code?, captcha }
// Needs SQL 0023.

import { createClient } from "npm:@supabase/supabase-js@2";

// Keep the same as USERNAME_EMAIL_DOMAIN in js/config.js and admin-users.
const USERNAME_EMAIL_DOMAIN = Deno.env.get("USERNAME_EMAIL_DOMAIN") ?? "students.example.com";
// Only the portal's own pages may call this from a browser.
const ALLOWED_ORIGINS = (Deno.env.get("SIGNUP_ALLOWED_ORIGINS") ?? "https://kambojnikhil1.github.io")
  .split(",").map((s) => s.trim()).filter(Boolean);

const LEVELS = ["igcse1", "igcse2", "as", "a2"];
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const RESERVED = /^(admin|administrator|teacher|staff|support|root|system|moderator|nikhil|bw)([._-]|\d|$)/;
const MIN_PASSWORD = 8;

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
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

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const headers = { ...cors(origin), "Content-Type": "application/json" };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Sign-up only works from the portal website." }, 403);

  const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY") ?? "";
  if (!turnstileSecret) return json({ error: "Sign-up is not switched on yet." }, 503);

  let b: any;
  try { b = await req.json(); } catch (_) { return json({ error: "Bad request" }, 400); }

  const full_name = String(b.full_name ?? "").replace(/\s+/g, " ").trim();
  const username = String(b.username ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const teacher = b.account === "teacher";
  const level = teacher ? "" : String(b.level ?? "");           // "" = all classes
  const join_code = teacher ? "" : String(b.join_code ?? "").trim();
  if (full_name.length < 2 || full_name.length > 60) return json({ error: "Please give your name (2 to 60 letters)." }, 400);
  if (/[<>{}@\/\\]|https?:/i.test(full_name)) return json({ error: "Your name can only have letters, spaces and simple punctuation." }, 400);
  if (!USERNAME_RE.test(username)) return json({ error: "Username: 3-40 characters, a-z, 0-9, dot, dash or underscore, starting with a letter or number." }, 400);
  if (RESERVED.test(username)) return json({ error: "That username is not available. Please pick another." }, 400);
  if (password.length < MIN_PASSWORD || password.length > 72) return json({ error: `Password must be ${MIN_PASSWORD} to 72 characters.` }, 400);
  if (password.toLowerCase().includes(username)) return json({ error: "Your password must not contain your username." }, 400);
  if (level && !LEVELS.includes(level)) return json({ error: "Choose your class level." }, 400);
  if (join_code.length > 20) return json({ error: "That join code was not recognised." }, 400);

  // 1. Captcha
  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const form = new FormData();
  form.append("secret", turnstileSecret);
  form.append("response", String(b.captcha ?? ""));
  if (ip) form.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const v = await r.json();
    if (!v.success) return json({ error: "The robot check did not pass. Please try again." }, 400);
  } catch (_) {
    return json({ error: "Could not check the robot test. Please try again in a minute." }, 503);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const ipHash = await sha256(`pp-signup:${ip || "unknown"}`);

  // A join code must be real before an account is made.
  if (join_code) {
    const { data: cls, error } = await admin.rpc("join_code_class", { p_code: join_code });
    if (error) return json({ error: "Sign-up is not ready yet (database update missing)." }, 503);
    if (!cls) {
      await admin.rpc("signup_check", { p_ip_hash: ipHash, p_with_code: false }); // count the miss
      return json({ error: "That join code was not recognised. Check it with your teacher, or leave it empty." }, 400);
    }
  }

  // 2. On/off switch and rate limits
  const { data: blocked, error: chkErr } = await admin.rpc("signup_check", { p_ip_hash: ipHash, p_with_code: !!join_code });
  if (chkErr) return json({ error: "Sign-up is not ready yet (database update missing)." }, 503);
  if (blocked) return json({ error: blocked }, 429);

  // 3. Make the account: never staff.
  const email = `${username}@${USERNAME_EMAIL_DOMAIN}`;
  const { data: made, error: mkErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
    app_metadata: { role: "student", username, self_signup: true },
  });
  if (mkErr) {
    if (/already|exists|registered/i.test(mkErr.message)) return json({ error: "That username is taken. Please pick another." }, 409);
    if (/password/i.test(mkErr.message)) return json({ error: "Please choose a stronger password." }, 400);
    return json({ error: "Could not make the account. Please try again later." }, 500);
  }
  const id = made.user.id;
  await admin.from("profiles").update({ full_name, username }).eq("id", id);

  // 4. Class placement (General, or a join request for the admin to approve).
  const { data: placed, error: finErr } = await admin.rpc("signup_finish", {
    p_user: id, p_ip_hash: ipHash, p_level: level, p_code: join_code || null,
    ...(teacher ? { p_kind: "teacher" } : {}),
  });
  if (finErr) {
    await admin.auth.admin.deleteUser(id);
    return json({ error: finErr.message || "Could not finish sign-up." }, 400);
  }
  return json({ ok: true, username, placed });
});
