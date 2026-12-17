import { createClient } from '../vendor/supabase-js-2.120.1.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, USERNAME_EMAIL_DOMAIN } from './config.js';

export const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.startsWith('YOUR-');

// Opened from a "reset your password" email? Read before the client below
// takes the tokens out of the address bar. The link comes back as
// <site>?reset=1#access_token=...&type=recovery (or #error=... if it expired).
export const recovery = {
  pending: typeof location !== 'undefined'
    && (new URLSearchParams(location.search).get('reset') === '1' || /[#&]type=recovery\b/.test(location.hash)),
  failed: typeof location !== 'undefined' && /[#&]error_code=/.test(location.hash)
    ? decodeURIComponent((location.hash.match(/error_description=([^&]*)/) || [])[1] || '').replace(/\+/g, ' ') || 'The link did not work.'
    : '',
};

// Where the reset email sends people back to (must be listed in Supabase >
// Authentication > URL Configuration > Redirect URLs).
export const resetRedirect = () => `${location.origin}${location.pathname}?reset=1`;

export const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

// True for the made-up addresses behind username logins (no real inbox).
export const isUsernameEmail = (email) => String(email || '').toLowerCase().endsWith(`@${USERNAME_EMAIL_DOMAIN}`);

// "nikhil" -> "nikhil@students.example.com"; real emails pass through.
export function loginEmail(idOrEmail) {
  const v = String(idOrEmail || '').trim().toLowerCase();
  return v.includes('@') ? v : `${v}@${USERNAME_EMAIL_DOMAIN}`;
}

// Throw on Supabase errors so views can use try/catch.
export async function q(promise) {
  const { data, error, count } = await promise;
  if (error) throw new Error(error.message || String(error));
  return count !== undefined && count !== null && data === null ? count : data;
}

export async function rpc(fn, args) {
  return q(sb.rpc(fn, args));
}

// Call the admin-users Edge Function with the current login.
export async function adminUsers(body) {
  const { data, error } = await sb.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j.error) msg = j.error; } catch (_) { /* ignore */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  // Anything else (e.g. Supabase's sample "Hello" function) means the wrong code is deployed.
  if (!data || !(data.user || data.results || data.ok)) {
    throw new Error('The account tool on Supabase did not answer as expected. In Supabase > Edge Functions, check that "admin-users" holds the code from supabase/functions/admin-users/index.ts.');
  }
  return data;
}

export function imageUrl(path) {
  if (!path) return '';
  if (/^https?:|^data:/.test(path)) return path;
  // Figures redrawn as code ship with the website: site:img/figures/x.svg
  if (path.startsWith('site:')) return new URL(path.slice(5), document.baseURI).href;
  return sb.storage.from('question-images').getPublicUrl(path).data.publicUrl;
}

// Profile columns anyone logged in may read. The email column is not one of
// them (migration 0013): staff get emails through addEmails().
export const PROFILE_COLS = 'id, role, full_name, username, student_code, is_active, created_at, updated_at';

// Adds .email to profile rows the current user may see emails for (staff:
// their people; everyone: themselves). Leaves rows as they are if that fails.
export async function addEmails(rows) {
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  if (!list.length) return rows;
  try {
    const ids = list.length > 200 ? null : list.map((r) => r.id);
    const found = await rpc('profile_emails', { p_ids: ids });
    const byId = new Map((found || []).map((r) => [r.id, r.email]));
    for (const r of list) if (byId.has(r.id)) r.email = byId.get(r.id);
  } catch (e) { console.warn('Emails not loaded:', e.message); }
  return rows;
}
