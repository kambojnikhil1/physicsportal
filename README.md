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

## Test reports and solved papers

After a student submits, they get a result report (score, each question right/wrong, topic breakdown, time taken,
teacher comments) and their paper with answers. Each test chooses when the report appears (after submitting,
after the deadline, after marking, or when the teacher presses **Release results**), whether it shows the full
breakdown or the score only, and when the solved paper (correct answers, mark scheme, explanations) appears.
The database enforces these rules (migration `0009_test_reports.sql`). Students, teachers and admin can save
the report and solved paper as PDF; teachers can export one PDF for a whole class from the assignment page.

## Free for visitors (no account)

The homepage links to pages anyone can use without signing up (migration `0020_guest_practice.sql`):

- **Simulators** (`#/sims`): every portal simulator. Missions tick for the visit; points need a login.
- **Practice** (`#/practice`): past paper MCQs by topic or paper with instant checking, and written questions
  with the mark scheme. Nothing is saved. The database hands guests at most 20 questions per request,
  never answers in bulk, keeps out questions that sit in a running or new test, and limits every visitor
  (hashed IP) and all guests together per hour and day (`portal_settings` key `guest`; `open: false` switches it off).
  A visitor's "Report a problem" goes to the Feedback inbox (question flags need a login).
- **Worksheet generator** (`#/worksheet`, small footer link; staff menu "Worksheets"): topic-wise sheets to print
  or save as PDF. Teachers get up to 100 questions, MCQ + written mixes and an answer key / mark schemes;
  everyone else gets question-only sheets of up to 20.

## Question insights

- **Question analysis** on every assignment: which questions most students missed, the wrong letter they chose,
  who lost marks, topic averages, CSV export, and a "check the key" warning.
- **Question bank** (admin): filter by tag; tick many questions and hide/show, set chapter, difficulty or level,
  or add/remove tags in one go.
- **Practice → From your tests**: students redo the questions they lost marks on in graded tests (only after results
  are released) and get their weakest topics to practise.
- **Forgot password?** on the login card for accounts with a real email (needs SMTP set up in Supabase).

Setup: run `supabase/migrations/0021_insights.sql`; see [docs/SETUP.md](docs/SETUP.md).

## Add questions

See [docs/ADDING-QUESTIONS.md](docs/ADDING-QUESTIONS.md).

## Import from Canvas

Courses → **Import from Canvas**. Run `tools/canvas-export.js` in the browser console on your Canvas site
(read-only; it saves a .zip of modules, pages, discussions, assignments and their images/files), then upload
the zip. Modules become chapters (mapped to past-paper topics P1–P25), items become pages, Canvas styling is
replaced by the universal course style, and images are optimised (WebP up to 1800 px, GIF/SVG kept),
framed, captioned, auto-sized and zoomable. No SQL needed.

## Later phases (planned in the schema)

2. Offline gradebook: CA1–CA4, unit/term tests, workbook, projects, weightage engine.
3. Revision hub: notes → simulation → video → practice → quiz, PWA, flashcards.
4. Gamification, settings (themes, sound, fonts). (Mistake bank and weak topics are now in Practice.)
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
