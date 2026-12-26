# Setting up the Physics Portal

The portal is a static website (GitHub Pages) that talks to a Supabase project
(database, logins, file storage). This takes about 20 minutes, once.

You never need the Supabase **secret / service_role** key in the website or in chat.
Only the project URL and the **publishable** (or legacy *anon*) key go in `js/config.js`.
Those two are public by design: the database security rules decide what each login can do.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com/dashboard> and click **New project**.
2. Pick a name (for example `physics-portal`), a strong database password (keep it safe), and the region closest to your school.
3. Wait until the project is ready.

## 2. Create the database

1. In the project, open **SQL Editor** and click **New query**.
2. Open `supabase/migrations/0001_phase1_core.sql` from this repository, copy all of it, paste it, and click **Run**.
3. You should see "Success. No rows returned".
4. Do the same with `supabase/migrations/0002_grants.sql` and then `0003_storage_read.sql` (lets logged-in users reach the tables; the security rules still decide what each person sees).

This creates every table, the security rules (Row Level Security), the test-taking functions, and the `question-images` storage bucket.

5. Then run every other file in `supabase/migrations/` **in number order** (`0004_site_feedback.sql` up to the highest number),
   one at a time, the same way. Each later feature (homepage feedback, courses, notices, practice, simulators, test reports,
   security hardening, written work, shuffling, sign-up, Practice zone) needs its file. `0017_self_signup.sql` also needs the
   sign-up steps further down before sign-up switches on.
6. Optional: `supabase/data/coded_figures_batch1.sql` swaps 22 question pictures for the lighter redrawn figures in
   `img/figures/` (`supabase/data/revert_coded_figures.sql` undoes it).

## 3. Turn off public sign-ups

Only the Admin should create accounts.

**Authentication → Sign In / Providers → Email**: keep Email enabled, and turn **off** "Allow new users to sign up".
(Optional) turn off "Confirm email" too. Accounts made by the Admin are confirmed automatically either way.

## 4. Deploy the account-management function

Creating student and teacher logins needs the secret key, so it runs on Supabase, not in the browser.

1. Open **Edge Functions → Deploy a new function → Via Editor**.
2. Name it exactly `admin-users`.
3. Replace the sample code with the contents of `supabase/functions/admin-users/index.ts` and click **Deploy**.

(With the Supabase CLI instead: `supabase functions deploy admin-users`.)

The function checks that the caller is an active Admin before doing anything.

## 5. Create your Admin login

1. **Authentication → Users → Add user → Create new user**. Enter your email and a password, tick **Auto Confirm User**, and create it.
2. Open **SQL Editor**, paste the following with your email, and run it:

   ```sql
   update public.profiles
      set role = 'admin', full_name = 'Your Name'
    where email = 'you@example.com';
   ```

   (The same snippet is in `supabase/seed/make_admin.sql`.)

## 6. Connect the website to the project

1. **Project Settings → API Keys**. Copy the **Project URL** (Settings → General / Data API) and the **publishable** key (`sb_publishable_…`). The legacy `anon` key also works.
2. Put them in `js/config.js`:

   ```js
   export const SUPABASE_URL = 'https://abcdefghijkl.supabase.co';
   export const SUPABASE_ANON_KEY = 'sb_publishable_…';
   ```

## 7. Publish on GitHub Pages

1. On GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**, branch `main`, folder `/ (root)`.
2. After a minute the portal is live at `https://<your-username>.github.io/physicsportal/`.

## 8. First steps inside the portal

1. Log in with your Admin email.
2. **Import** → choose `question-bank.normalized.json` and the `images` folder from the question bank export → **Start import**.
   Re-running is safe: existing questions are skipped unless you tick "Overwrite".
3. **Question bank → Set level by chapter**: tick the chapters you teach in Sec 3 and choose IGCSE 1, then the Sec 4 chapters and IGCSE 2.
4. **Classes → New class** for each class (Sec3 A, Sec4 B, …).
5. **Users → Add account** or **Add from CSV** for students and teachers. Students without email get a username login.
6. **Classes** → open a class → add its teacher(s).
7. **Tests → New test** → add questions → **Assign**.

## Student logins without email

A username such as `aarav.s` is stored as `aarav.s@students.example.com`. No email is ever sent to that address.
Students type just `aarav.s` on the login page. The domain is set in two places that must match:
`USERNAME_EMAIL_DOMAIN` in `js/config.js` and in `supabase/functions/admin-users/index.ts`.

## Public sign-up (BW and General classes)

Anyone can make a student account from the **Sign up** page. They are put in
the **General** class for the level they choose. Your school classes are
**BW** classes: General and BW students never share a class, test, result,
notice or roster, and nobody can be in both. To reach a BW class a student
types that class's **join code** (Classes > open a class > Make code) and a
teacher approves the request under **Sign-ups**.

Sign-up stays **off** until you do these steps once:

1. Run `supabase/migrations/0017_self_signup.sql` in the SQL Editor.
2. Make a free Cloudflare Turnstile widget (dash.cloudflare.com > Turnstile >
   Add widget). Hostname: `kambojnikhil1.github.io`. Mode: Managed.
   You get a **site key** and a **secret key**.
3. Supabase > Edge Functions > Secrets: add `TURNSTILE_SECRET_KEY` = the
   secret key.
4. Supabase > Edge Functions > Deploy a new function named `public-signup`
   with the code from `supabase/functions/public-signup/index.ts`. In its
   settings turn **Verify JWT** OFF (visitors are not logged in).
5. Put the **site key** in `js/config.js` as `TURNSTILE_SITE_KEY`.
   (Claude can do this once you send the site key; it is public.)
6. Keep Supabase's own "Allow new users to sign up" **off** (step 3 above).
   The function makes accounts itself, after the robot check and limits.

Turn sign-up off at any time with the switch on the **Sign-ups** page, and
change the hourly/daily limits there. Courses have a "Which groups see it"
setting: existing courses are open to both; untick General to keep one for BW.
General students see every published course that is open to General (all
classes), simulators, practice, profile and help, but not the test results or
requests area (those are for BW classes).

### One learner account (SQL 0024)

Run `supabase/migrations/0024_one_learner.sql` in the SQL Editor **before** the
matching website version goes live. It is safe to run twice and deletes nothing.

- Everyone who signs up is a **learner**. Practice, simulators, courses, notes and
  the question paper maker (with answers) are open to every learner. Visitors can
  use them too, without saving, and without answers in the paper maker.
- Only the admin controls stay closed.
- **Brainworks** page (admin menu): add any learner to a Brainworks class, follow
  their tests, written work, pages and simulators, and print class or learner
  reports. Practice scores are not shown, because learners are told they are private.

### Google (public pages)

`node tools/build-site.mjs` builds `guide/`, `notes/`, `simulators/`, `papers/`,
`questions/` and `sitemap.xml`. After the site is live, open Google Search Console, add the site
address as a "URL prefix" property, verify it, then submit `sitemap.xml` under Sitemaps.

## Forgot password (teachers and admins)

The login card has a **Forgot password?** link. It emails a reset link to
accounts with a real email address. Students with a username have no inbox,
so their teacher still resets them (Users / My students). Set this up once:

1. Supabase > **Authentication > URL Configuration**: set **Site URL** to
   `https://kambojnikhil1.github.io/physicsportal/` and add
   `https://kambojnikhil1.github.io/physicsportal/**` under **Redirect URLs**.
   Without this the link opens the wrong page.
2. Supabase > **Authentication > Emails > SMTP Settings**: add your own email
   sender (Gmail, Brevo, Resend, Zoho…). Supabase's built-in sender only
   delivers to members of your Supabase team, and only a few emails an hour,
   so teachers will not get the link until this is set.
3. (Optional) **Authentication > Emails > Templates > Reset password**: change
   the wording. Keep `{{ .ConfirmationURL }}` as the link.

The link works once and expires after an hour (Supabase default). The person
picks a new password and is logged straight in.

## 3D simulators (SQL 0022)

Run `supabase/migrations/0022_sims_3d.sql` once in the SQL Editor. It switches on mission points for the 19 new simulators. They work without it, but points are not saved.

## Question insights (SQL 0021)

Run `supabase/migrations/0021_insights.sql` once in the SQL Editor. It switches on:

- **Question bank** (admin): tick questions (or "Select all N matching") and
  hide / show them, set chapter, difficulty or level, or add / remove tags.
  The tag box filters the bank by tag (also in the test builder); click a
  `#tag` on any question to filter by it.
- **Practice** (students): a **From your tests** panel with the questions
  they lost marks on in graded tests and their weakest topics. A test question
  only appears once that test's full report is released to the student, and it
  drops off once they get it right in Practice.

**Question analysis** on each assignment page (Results > an assignment) needs
no SQL: per question, the class's % of marks, how many chose each MCQ letter,
who lost marks, a by-topic table, CSV export, and a warning when more
students chose one wrong letter than the key (often a wrong key).

## Who can do what

| | Admin | Teacher | Student |
|---|---|---|---|
| Create / edit / delete accounts, classes | ✓ | – | – |
| Add / edit / delete questions & papers, import | ✓ | – (can flag problems) | – |
| Build tests | ✓ | ✓ (edit only their own) | – |
| Assign tests | anyone | their classes / students | – |
| See results, mark, comment | everyone | their classes' students | own results and comments |
| Answer requests (retest, review, flags) | all | their students' | send their own |
| Change scores or profile | ✓ | marks for their students | never |

These rules are enforced in the database (Row Level Security), not just hidden in the page.
Students never see correct answers before the test's reveal setting allows it, and MCQs are marked on the server.
