# Upskill: coach dashboard

An internal dashboard that answers one question for a coach: **who is on track, who is at risk, and what should each learner take next?**

It is deliberately *not* a course catalog. Courses only show up as a learner's own progress or as the single recommended next step.

Stack: **React + Vite + MUI** (frontend), **Node + Express** (API), **SQLite via `node:sqlite`** (built into Node 22, so there is no database server to install).

| Coach view (desktop) | Recommend + enroll (phone) |
|---|---|
| <img src="docs/desktop-coach-view.png" alt="Triage list with an at-risk learner, their goals, courses and recommendation" width="560"> | <img src="docs/phone-recommend-enroll.png" alt="Phone layout showing the recommended course and Enroll button" width="220"> |

---

## Run it

Requires **Node 22.13+**.

```bash
npm run setup      # installs both apps and seeds server/upskill.db
npm run api        # terminal 1: API on http://localhost:4000
npm run dev        # terminal 2: app on http://localhost:5173
npm test           # 14 tests: rules + API (in-memory DB)
```

`npm run seed` resets the database to the seed state at any time (safe while the API is running).

**Demo clock.** The seed data is from early October 2026, so "today" would make every learner look idle. The API evaluates "now" as **2026-10-06 12:00 IST**, and the header shows an *As of* chip. Start the API with `AS_OF=now` to use the real clock. `SLOW_MS=800` adds latency to every API call so you can see the loading states.

**Signing in.** The header's "Signed in as" picker stands in for auth. It sends `X-Coach-Id`, and the API scopes every query to that coach's center. Try *Sameer Joshi · Pune* to see the scoping.

---

## What a coach sees

| Must-have | Where |
|---|---|
| 1. Student picker: goals, earned skills, active days (last 7) | "Student" dropdown → summary card. Active days shows as a count plus a 7-day strip. |
| 2. My courses: % complete, on-track / at-risk | Courses card. At-risk courses are sorted first and show the idle time in red. Completed courses are marked *Completed*, not at-risk. |
| 3. Recommend next: one course + short reason | "Recommended next" card. |
| 4. Enroll, UI updates | Enroll button on the recommendation. The API returns the recomputed learner view, so the course list, goal progress, recommendation and triage list all update immediately, and a toast confirms. |
| 5. ≥3 seeded students, empty / loading / error states, phone-friendly | 5 students across 2 centers. Skeletons while loading. Errors show a Retry button. Every empty state has a message. Tested at 375px: on phones the layout switches to *Triage / Student* tabs. |

### Rules (implemented once, in [server/src/rules.js](server/src/rules.js))

- **Percent complete** = completed lessons / total lessons.
- **Skill earned** when a course that teaches it is **≥ 80%** complete. Integer math (`completed*5 >= total*4`), so there is no float error at the boundary.
- **At-risk** = an incomplete course with **more than 3 days** since last activity (exactly 3 days is still on-track). A new enrollment with no lessons yet counts from its enrollment date.
- **Eligible** = **every** prerequisite is **100%** complete. 80% earns the skill but does not unlock the next course.
- **Active day** = a calendar day, in the *center's* timezone, with at least one learning event. The window is 7 days including today.
- **Recommendation**: from courses the learner's center offers, that they aren't enrolled in, and that are eligible, keep only those that move a goal forward. A course qualifies if it teaches an unearned goal skill directly, or unlocks a course that does. Rank by direct goal matches, then goal courses unlocked, then shorter course. If nothing qualifies, it explains instead of recommending something unrelated:
  *keep going* ("9 more lessons in React Basics earns react") → *blocked* ("Finish SQL Fundamentals to unlock…") → *all goals earned* / *no goals set*.

The frontend contains no rule logic. It renders what the API computes, so the triage list and the learner view can't disagree.

### Add-ons (3)

1. **Triage list (coach).** Every learner in the coach's center, sorted *at-risk → no active course → on-track*, then by longest idle. Each row says *why* ("Building Dashboards · idle 7 days"). The brief asks for a "fast view of who is at risk", and a picker alone makes you open each learner to find out. This view is the coach's home screen.
2. **Goal gap (learner).** Each goal shows how far away it is: "react: 9 lessons to go in React Basics". This turns a percentage into a concrete next action, and it's what a coach would say in a check-in.
3. **Check-in log (coach).** One line per check-in ("Called, back Monday"), shown on the learner and as "Nudged 2 days ago" in triage. This stops two coaches chasing the same learner and makes follow-ups visible. Check-ins belong to the center that wrote them.

Also included, because the seed data surfaced it: a **"Enrolled before finishing a prerequisite"** warning. Aisha is in React Basics while JavaScript Essentials is at 83%. Enrollment through the app enforces eligibility, but historical data may not, and a coach should know.

### What I chose not to build

- **Course catalog / browse / search.** Out of scope per the brief. The only way to enroll is the one recommended course. That keeps coaches on the goal path, and the API still validates eligibility for any course ID.
- **Lesson tracking UI.** Progress comes from the learning platform. I log activity events but don't provide a "mark lesson done" button.
- **Real auth, roles, admin screens, multi-tenant UI.** A coach picker plus server-side scoping is enough to prove the model. Moving a learner between centers is API-only.
- **Notifications / email nudges.** The check-in log is the useful 80% without the integration work.
- **Charts.** A count plus a 7-day strip reads faster than a chart for a 7-point series.

---

## Schema

Normalized SQLite. The JSON files in `server/data/` are only the import format for [seed.js](server/src/seed.js). Full DDL: [server/src/schema.sql](server/src/schema.sql).

```mermaid
erDiagram
  center ||--o{ coach : employs
  center ||--o{ center_course : offers
  course ||--o{ center_course : "offered at"
  course ||--o{ course_skill : teaches
  skill  ||--o{ course_skill : "taught by"
  course ||--o{ course_prerequisite : requires
  course ||--o{ course_prerequisite : "is prerequisite of"
  student ||--o{ student_goal : wants
  skill   ||--o{ student_goal : "wanted by"
  student ||--o{ student_center_membership : "belongs to (history)"
  center  ||--o{ student_center_membership : has
  student ||--o{ enrollment : takes
  course  ||--o{ enrollment : "taken in"
  center  ||--o{ enrollment : "enrolled at"
  enrollment ||--o{ learning_activity : logs
  coach   ||--o{ coach_nudge : writes
  student ||--o{ coach_nudge : about
```

| Table | Primary key | Foreign keys / constraints | Notes |
|---|---|---|---|
| `center` | `id` | `name` unique | Has `timezone`, which defines an "active day". |
| `coach` | `id` | `center_id → center` | A coach belongs to exactly one center. |
| `skill` | `id` (slug) | | Shared vocabulary for goals and course outcomes. |
| `course` | `id` | `total_lessons > 0` | `total_lessons` lives here, not repeated per learner. |
| `course_skill` | (`course_id`, `skill_id`) | both FK | M:N. |
| `course_prerequisite` | (`course_id`, `prerequisite_id`) | both FK → `course`, `course_id <> prerequisite_id` | M:N self-reference. |
| `center_course` | (`center_id`, `course_id`) | both FK | Which shared courses a center runs. |
| `student` | `id` | | Global identity, not tied to a center. |
| `student_goal` | (`student_id`, `skill_id`) | both FK | M:N. |
| `student_center_membership` | `id` | `student_id`, `center_id` FK; **partial unique index on `student_id` where `ended_at IS NULL`** | History of where a learner is based. At most one current center. |
| `enrollment` | `id` | `student_id`, `course_id`, `center_id` FK; **unique (`student_id`, `course_id`)** | `completed_lessons` is the progress. `center_id` = where it was enrolled. |
| `learning_activity` | `id` | `enrollment_id` FK, index (`enrollment_id`, `occurred_at`) | One row per learning session. Last active and active days are derived from it. |
| `coach_nudge` | `id` | `coach_id`, `student_id`, `center_id` FK | Add-on 3. |

**Derived, never stored:** percent complete, earned skills, on-track/at-risk, last active, active days, eligibility, recommendation. Storing any of these would let them drift from the facts they come from.

**Mapping the provided files:** `progress.json` is split. `completedLessons` goes onto `enrollment`, `totalLessons` onto `course` (the seed checks it is consistent across learners), and `lastActiveAt` becomes a `learning_activity` row. All timestamps are stored as UTC ISO-8601.

**Seed:** the catalog is exactly the 6 provided courses. The 3 provided learners are loaded as given. I added only what the demo needs: *Kabir* (Hyderabad, goal frontend, no courses yet, to show Recommend → Enroll), *Meera* (Pune, to show coach scoping), a couple of extra activity events so active days vary, and two centers and coaches. See [server/data/extras.json](server/data/extras.json) and [centers.json](server/data/centers.json).

---

## Multi-center

| Shared across centers | Per center |
|---|---|
| `skill`, `course`, `course_skill`, `course_prerequisite` (one catalog, one set of rules) | `center` (+ timezone), `coach`, `center_course` (what each center offers) |
| `student`, `student_goal`, `enrollment` + `learning_activity` (a learner's record) | `student_center_membership` (who is here *now*), `enrollment.center_id` (where it happened), `coach_nudge` |

- **A coach sees only their center.** Every learner query joins `student_center_membership` on `center_id = coach.center_id AND ended_at IS NULL`. A learner outside the center returns **404**, not 403, so a coach can't even tell they exist. Recommendations only use courses in the coach's `center_course`. Covered by tests.
- **A learner can move.** `POST /api/students/:id/move {centerId}` closes the current membership and opens a new one in a single transaction. Goals, enrollments and progress are keyed to the student, not the center, so they come along. The old center loses access immediately. Old check-in notes stay with the center that wrote them. Covered by tests.
- **Later:** add an `organization` table above `center` if several orgs ever share an install. For real auth, replace the `X-Coach-Id` header with a session, and the same middleware does the scoping. A coach covering two centers becomes a `coach_center` join table. Per-center course content changes would be an override table on `center_course`, keeping the shared course row.

---

## API

All routes except `/api/coaches` require `X-Coach-Id` and are scoped to that coach's center.

| Method | Path | |
|---|---|---|
| GET | `/api/coaches` | Sign-in picker |
| GET | `/api/me` | Coach, center, evaluation time |
| GET | `/api/students` | Triage list for the center |
| GET | `/api/students/:id` | Full learner view (summary, courses, recommendation, check-ins) |
| POST | `/api/students/:id/enrollments` `{courseId}` | 201 + updated view; 409 if already enrolled; 422 if not eligible or not offered |
| POST | `/api/students/:id/nudges` `{note}` | 201 + updated view |
| POST | `/api/students/:id/move` `{centerId}` | Move learner to another center |

## Layout

```
server/
  data/            seed input (provided JSON + centers.json + extras.json)
  src/schema.sql   DDL
  src/rules.js     all business rules (pure, unit-tested)
  src/repo.js      queries + view assembly, center-scoped
  src/app.js       Express routes, coach scoping middleware
  test/            node:test: rules + API against an in-memory DB
src/
  pages/           CoachDashboard (triage + learner), Dashboard (learner view)
  components/      Summary, Courses, Recommendation, Check-ins, Roster, state views
```

---

## How I used Claude

> _Draft: edit this to match exactly what you did._

I used **Claude Code** (Anthropic's coding assistant in VS Code) as a pair programmer:

- **Used it for:** scaffolding the Express API and React components, writing the SQL schema from my table design, writing the `node:test` tests, and checking the UI in headless Chrome at desktop and phone widths.
- **Decided myself / reviewed:** the product scope (triage-first coach view, what not to build), the add-ons, the multi-center model (global learner + membership history, per-center offering), and the rule edge cases (exactly 80%, exactly 3 days, prerequisites need 100%). I read and ran all generated code. The tests pin the rules at their boundaries.
- **Changed during the work:** switched from Prisma + Postgres to built-in SQLite so reviewers can run it with only Node, and kept the catalog to the 6 provided courses.
