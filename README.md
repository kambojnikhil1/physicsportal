# Physics Portal

One place for physics classes: question bank, tests and quizzes, results, teacher comments,
and student feedback / retest requests. For IGCSE 1 (Sec 3), IGCSE 2 (Sec 4), AS (Sec 5) and A Level (Sec 6).

- **Frontend:** plain HTML/CSS/JavaScript modules, no build step, hosted on GitHub Pages.
- **Backend:** Supabase (Postgres with Row Level Security, Auth, Storage, one Edge Function).

Setup steps: **[docs/SETUP.md](docs/SETUP.md)**.

## Phase 1 (this version)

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

## Later phases (planned in the schema)

2. Offline gradebook: CA1–CA4, unit/term tests, workbook, projects, weightage engine.
3. Revision hub: notes → simulation → video → practice → quiz, PWA, flashcards.
4. Gamification, mistake bank, weak-topic quiz, settings (themes, sound, fonts).
5. Report cards (PDF) and analytics.

## Layout

```
index.html              app shell (hash routes: #/staff/..., #/me/...)
css/app.css             styles
js/config.js            Supabase URL + publishable key (fill in)
js/app.js               auth + router + navigation
js/render.js            question rendering (figures, tables, KaTeX maths)
js/views/staff/*.js     admin & teacher pages
js/views/student/*.js   student pages
supabase/migrations/    database schema, security rules, test functions
supabase/functions/     admin-users Edge Function (account management)
supabase/seed/          make_admin.sql
```
