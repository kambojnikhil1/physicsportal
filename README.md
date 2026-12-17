# Physics Portal

One place for physics classes: public homepage and sign-up, courses and notes, simulators,
question bank, tests and quizzes, Practice zone, written work with teacher marking, results and reports,
notices, teacher comments, and student feedback / retest requests. For IGCSE 1 (Sec 3), IGCSE 2 (Sec 4), AS (Sec 5) and A Level (Sec 6).

- **Frontend:** plain HTML/CSS/JavaScript modules, no build step, hosted on GitHub Pages.
- **Backend:** Supabase (Postgres with Row Level Security, Auth, Storage, two Edge Functions).

Setup steps: **[docs/SETUP.md](docs/SETUP.md)**.

## Accounts, tests and results (Phase 1)

- Role-based login: Admin, Teacher, Student. Students can log in with a username (no email needed).
- **Admin:** users (single or CSV bulk, reset passwords, disable, delete), classes/batches and their teachers,
  question bank and papers (add/edit/delete questions, images, answers, mark schemes, chapters, difficulty, level),
  importer for the old bank, tests (from the bank or random by chapter), assignment to classes or students with
  open/deadline/attempt limits, results per assignment with CSV export, marking structured answers,
  comments, feedback & retest queue.
- **Teacher:** the same tools scoped to their own classes, without account/question management.
- **Student:** home with tests to do, timed test taking with autosave, results (answers revealed per test setting),
  full history and activity, teacher comments, retest / score review / question / paper / marking / portal requests.
  Students cannot edit any score, record or profile data.

## Test reports and solved papers

After a student submits, they get a result report (score, each question right/wrong, topic breakdown, time taken,
teacher comments) and their paper with answers. Each test chooses when the report appears (after submitting,
after the deadline, after marking, or when the teacher presses **Release results**), whether it shows the full
breakdown or the score only, and when the solved paper (correct answers, mark scheme, explanations) appears.
The database enforces these rules (migration `0009_test_reports.sql`). Students, teachers and admin can save
the report and solved paper as PDF; teachers can export one PDF for a whole class from the assignment page.

## Import from Canvas

Courses → **Import from Canvas**. Run `tools/canvas-export.js` in the browser console on your Canvas site
(read-only; it saves a .zip of modules, pages, discussions, assignments and their images/files), then upload
the zip. Modules become chapters (mapped to past-paper topics P1–P25), items become pages, Canvas styling is
replaced by the universal course style, and images are optimised (WebP up to 1800 px, GIF/SVG kept),
framed, captioned, auto-sized and zoomable. No SQL needed.

## Later phases (planned)

2. Offline gradebook: CA1–CA4, unit/term tests, workbook, projects, weightage engine.
3. Revision hub: notes → simulation → video → practice → quiz, PWA, flashcards.
4. Gamification, mistake bank, weak-topic quiz, settings (themes, sound, fonts).
5. Report cards (PDF) and analytics.

## Layout

```
index.html              app shell (hash routes: #/staff/..., #/me/..., #/welcome)
css/*.css               styles (app, homepage, courses, practice, reports, written work)
js/config.js            Supabase URL, publishable key, Turnstile site key (all public)
js/app.js               auth + router + navigation
js/supa.js              Supabase client and shared queries
js/render.js            question rendering (figures, tables, KaTeX maths, shuffling)
js/course/*.js          course pages: composer, sanitising, diagrams, export, written tasks
js/views/home.js        public homepage (teacher bio, FAQ and puzzles are consts at the top)
js/views/staff/*.js     admin & teacher pages
js/views/student/*.js   student pages
js/views/learn/*.js     course reader, chapter practice and topic quizzes
sims/                   simulators: one standalone HTML page each + kit.js/kit.css + catalog.js
content/src/            source of the ready-made course packs (edit these)
content/packs/          built packs (node tools/build-packs.mjs)
img/figures/            question figures redrawn as SVG (see supabase/data/)
vendor/                 self-hosted libraries (see vendor/README.md; no CDN scripts)
tools/                  build-packs.mjs, canvas-export.js, figure redraw scripts
supabase/migrations/    database schema and security rules; run in number order
supabase/data/          optional data scripts (coded figures and their undo)
supabase/functions/     admin-users (account management), public-signup (sign-up with Turnstile)
supabase/seed/          make_admin.sql
docs/SETUP.md           setup from scratch
```
