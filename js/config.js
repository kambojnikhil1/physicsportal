// Portal settings. Fill these in after creating your Supabase project
// (Supabase dashboard > Project Settings > API keys).
// The publishable/anon key is SAFE to put here: it can only do what the
// database security rules allow. NEVER put the secret / service_role key here.
export const SUPABASE_URL = 'https://avkzwjbzrdvyiqiguthp.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_hiW4kEbcROmYIQ8Qw-gc9g_RLzh1LES';

// Students without an email log in with a username; it is turned into
// <username>@<this domain> behind the scenes. Must match the admin-users function.
export const USERNAME_EMAIL_DOMAIN = 'students.example.com';

// Public sign-up: Cloudflare Turnstile *site* key (public, safe here). Its
// secret key goes only in Supabase > Edge Functions > Secrets as
// TURNSTILE_SECRET_KEY. Leave empty to keep sign-up switched off.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAG0cJwcfega_gbVA';

export const PORTAL_NAME = 'Physics Portal';

export const LEVELS = [
  { value: 'igcse1', label: 'IGCSE 1 (Sec 3)' },
  { value: 'igcse2', label: 'IGCSE 2 (Sec 4)' },
  { value: 'as', label: 'AS Level (Sec 5)' },
  { value: 'a2', label: 'A Level (Sec 6)' },
];
