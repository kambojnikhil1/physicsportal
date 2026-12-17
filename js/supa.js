import { createClient } from '../vendor/supabase-js-2.120.1.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, USERNAME_EMAIL_DOMAIN } from './config.js';

export const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.startsWith('YOUR-');

export const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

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
