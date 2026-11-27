# Upskill: coach dashboard

An internal dashboard that answers one question for a coach: **who is on track, who is at risk, and what should each learner take next?**

It is deliberately *not* a course catalog. Courses only show up as a learner's own progress or as the single recommended next step.

Stack: **React + Vite + MUI** (frontend), **Node + Express** (API). No database: the API loads the JSON files in `server/data/` into memory at startup, so there is nothing to install beyond Node.

| Coach view (desktop) | Recommend + enroll (phone) |
|---|---|
| <img src="docs/desktop-coach-view.png" alt="Triage list with an at-risk learner, their goals, courses and recommendation" width="560"> | <img src="docs/phone-recommend-enroll.png" alt="Phone layout showing the recommended course and Enroll button" width="220"> |

---

## Run it

Requires **Node 20+**.

```bash
npm run setup      # installs both apps
npm run api        # terminal 1: API on http://localhost:4000
npm run dev        # terminal 2: app on http://localhost:5173
```

**Data resets on restart.** Enrollments, check-ins and moves are kept in memory only. Restarting the API returns to the seed state. The JSON files are never written to.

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

## Data model

There is **no database**. The API reads the JSON files in [server/data/](server/data/) once at startup ([store.js](server/src/store.js)) and builds normalized in-memory collections: each fact is stored once and linked by IDs. Writes (enroll, check-in, move) update those collections in memory and are lost on restart. The JSON files are never modified.

The logical model:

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
  student ||--o{ membership : "belongs to (history)"
  center  ||--o{ membership : has
  student ||--o{ enrollment : takes
  course  ||--o{ enrollment : "taken in"
  center  ||--o{ enrollment : "enrolled at"
  enrollment ||--o{ learning_activity : logs
  coach   ||--o{ nudge : writes
  student ||--o{ nudge : about
```

| Entity | Key | References / rules (enforced in code) | Source file | Notes |
|---|---|---|---|---|
| `center` | `id` | | `centers.json` | Has `timezone`, which defines an "active day". |
| `coach` | `id` | `centerId → center` | `centers.json` | A coach belongs to exactly one center. |
| `skill` | slug | | derived from courses + goals | Shared vocabulary for goals and course outcomes. |
| `course` | `id` | `totalLessons > 0` | `courses.json` (+ `totalLessons` from `progress.json`) | `totalLessons` lives on the course, not repeated per learner. The loader checks it is consistent. |
| course → skills | (`courseId`, `skill`) | | `courses.json` `skillsTaught` | M:N. |
| course → prerequisites | (`courseId`, `prereqId`) | prerequisite must be a known course | `courses.json` `prerequisites` | M:N self-reference. |
| `center_course` | (`centerId`, `courseId`) | | `centers.json` `centerCourses` | Which shared courses a center runs. |
| `student` | `id` | | `students.json` | Global identity, not tied to a center. |
| student → goals | (`studentId`, `skill`) | | `students.json` `goals` | M:N. |
| `membership` | (`studentId`, `startedAt`) | at most one with `endedAt = null` per student | `centers.json` `memberships` | History of where a learner is based. |
| `enrollment` | `id` | `studentId`, `courseId`, `centerId`; **one per (student, course)** | `enrollments.json` + `progress.json` | `completedLessons` is the progress. `centerId` = where it was enrolled. |
| `learning_activity` | | `enrollmentId → enrollment` | `progress.json` `lastActiveAt` + `extras.json` | One entry per learning session. Last active and active days are derived from it. |
| `nudge` | `id` | `coachId`, `studentId`, `centerId` | created at runtime | Add-on 3. |

**Derived, never stored:** percent complete, earned skills, on-track/at-risk, last active, active days, eligibility, recommendation. Storing any of these would let them drift from the facts they come from.

**Mapping the provided files:** `progress.json` is split. `completedLessons` goes onto the enrollment, `totalLessons` onto the course, and `lastActiveAt` becomes a learning-activity entry. All timestamps are normalized to UTC ISO-8601.

**Seed:** the catalog is exactly the 6 provided courses. The 3 provided learners are loaded as given. I added only what the demo needs: *Kabir* (Hyderabad, goal frontend, no courses yet, to show Recommend → Enroll), *Meera* (Pune, to show coach scoping), a couple of extra activity events so active days vary, and two centers and coaches. See [server/data/extras.json](server/data/extras.json) and [centers.json](server/data/centers.json).

**Why no database:** I kept the stack to Node and React only, so the project runs with `npm install` and nothing else. The model above maps one-to-one onto tables if persistence is needed later. Each entity becomes a table and each M:N pair a join table, with the "enforced in code" rules as unique and foreign-key constraints.

---

## Multi-center

| Shared across centers | Per center |
|---|---|
| `skill`, `course`, course skills, course prerequisites (one catalog, one set of rules) | `center` (+ timezone), `coach`, `center_course` (what each center offers) |
| `student`, goals, `enrollment` + `learning_activity` (a learner's record) | `membership` (who is here *now*), `enrollment.centerId` (where it happened), `nudge` |

- **A coach sees only their center.** Every learner lookup goes through the current membership (`centerId = coach.centerId` and `endedAt = null`). A learner outside the center returns **404**, not 403, so a coach can't even tell they exist. Recommendations only use courses in the coach's `center_course`.
- **A learner can move.** `POST /api/students/:id/move {centerId}` closes the current membership and opens a new one. Validation happens before any change, so a rejected request leaves nothing half-done. Goals, enrollments and progress are keyed to the student, not the center, so they come along. The old center loses access immediately. Old check-in notes stay with the center that wrote them.
- **Later:** add an `organization` entity above `center` if several orgs ever share an install. For real auth, replace the `X-Coach-Id` header with a session, and the same middleware does the scoping. A coach covering two centers becomes a coach ↔ center link. Per-center course content changes would be an override on `center_course`, keeping the shared course row.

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
  data/            provided JSON + centers.json + extras.json (read-only)
  src/store.js     loads JSON into normalized in-memory collections
  src/rules.js     all business rules (pure functions)
  src/repo.js      lookups + view assembly, center-scoped
  src/app.js       Express routes, coach scoping middleware
src/
  pages/           CoachDashboard (triage + learner), Dashboard (learner view)
  components/      Summary, Courses, Recommendation, Check-ins, Roster, state views
```

---

## How I used Claude

I built this with **Claude Code** (Anthropic's coding agent, running in VS Code) as a pair programmer. Most of the code was written by Claude from my instructions. I steered the scope, made the stack and trade-off decisions, and reviewed and ran the result.

**What Claude did**

- **Read the brief and the seed JSON** and proposed the approach: a triage-first coach view, rules on the server, and a normalized data model with a membership history for multi-center.
- **Wrote the code:** the Express API ([app.js](server/src/app.js), [repo.js](server/src/repo.js), [store.js](server/src/store.js)), the business rules ([rules.js](server/src/rules.js)), and the React + MUI frontend (pages, components, the `useAsync` hook, the API client).
- **Suggested the add-ons** (triage list, goal gap, check-in log) and the "enrolled before finishing a prerequisite" warning, which came from spotting that Aisha's seed data breaks the eligibility rule.
- **Checked its own work:** ran the API with curl, built the frontend, and drove headless Chrome to click Enroll, test a 375px phone width and confirm coach scoping. This caught real bugs: a recommendation that said "blocked" where "keep going" was more useful, poor skill names ("Css"), page overflow on phones, and a vague error message when the API is down.
- **Wrote this README.**

**What I decided**

- **Stack:** Node and React only. I first had Prisma + Postgres. Then I moved to SQLite, and finally removed the database entirely so the project runs with nothing but `npm install`.
- **Seed:** keep the catalog to the 6 provided courses (no invented courses), per the brief.
- **Scope cuts:** I removed the automated tests and unused files and packages to keep the repo small.
- **Review:** I read the generated code, ran the app locally, and checked the rules against the brief (80% earns a skill, more than 3 days idle is at-risk, prerequisites must be 100% complete).

**What I'd watch for:** Claude was fast at scaffolding and at checking UI flows end to end. The places where I had to step in were product and trade-off calls (database vs. simplicity, what to cut), not syntax.
