-- Upskill schema (SQLite). Normalized; the seed JSON files are only an import source.
--
-- SHARED across centers : skill, course, course_skill, course_prerequisite, student, student_goal
-- PER CENTER            : center, coach, center_course, student_center_membership,
--                         enrollment.center_id, coach_nudge
--
-- Derived (never stored): percent complete, earned skills, on-track / at-risk,
--                         active days, recommendation.

PRAGMA foreign_keys = ON;

-- ---------- Tenancy ----------
CREATE TABLE center (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL UNIQUE,
  timezone  TEXT NOT NULL DEFAULT 'Asia/Kolkata'   -- "active day" is a calendar day in the center's timezone
);

CREATE TABLE coach (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  center_id  TEXT NOT NULL REFERENCES center(id)    -- a coach belongs to exactly one center
);
CREATE INDEX idx_coach_center ON coach(center_id);

-- ---------- Shared catalog ----------
CREATE TABLE skill (
  id    TEXT PRIMARY KEY,            -- slug, e.g. 'react'
  name  TEXT NOT NULL
);

CREATE TABLE course (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  total_lessons  INTEGER NOT NULL CHECK (total_lessons > 0)
);

CREATE TABLE course_skill (                       -- M:N course teaches skill
  course_id  TEXT NOT NULL REFERENCES course(id) ON DELETE CASCADE,
  skill_id   TEXT NOT NULL REFERENCES skill(id),
  PRIMARY KEY (course_id, skill_id)
);
CREATE INDEX idx_course_skill_skill ON course_skill(skill_id);

CREATE TABLE course_prerequisite (                -- M:N self-reference on course
  course_id        TEXT NOT NULL REFERENCES course(id) ON DELETE CASCADE,
  prerequisite_id  TEXT NOT NULL REFERENCES course(id),
  PRIMARY KEY (course_id, prerequisite_id),
  CHECK (course_id <> prerequisite_id)
);

CREATE TABLE center_course (                      -- which shared courses a center offers
  center_id  TEXT NOT NULL REFERENCES center(id) ON DELETE CASCADE,
  course_id  TEXT NOT NULL REFERENCES course(id),
  PRIMARY KEY (center_id, course_id)
);

-- ---------- Learners (global identity, so they can move between centers) ----------
CREATE TABLE student (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL
);

CREATE TABLE student_goal (                       -- M:N student wants skill
  student_id  TEXT NOT NULL REFERENCES student(id) ON DELETE CASCADE,
  skill_id    TEXT NOT NULL REFERENCES skill(id),
  PRIMARY KEY (student_id, skill_id)
);

CREATE TABLE student_center_membership (          -- history of where a learner is based
  id          INTEGER PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES student(id) ON DELETE CASCADE,
  center_id   TEXT NOT NULL REFERENCES center(id),
  started_at  TEXT NOT NULL,                      -- ISO-8601 with offset
  ended_at    TEXT,                               -- NULL = current center
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
-- at most one current center per learner
CREATE UNIQUE INDEX uq_membership_current
  ON student_center_membership(student_id) WHERE ended_at IS NULL;
CREATE INDEX idx_membership_center_current
  ON student_center_membership(center_id) WHERE ended_at IS NULL;

-- ---------- Learning ----------
CREATE TABLE enrollment (
  id                 INTEGER PRIMARY KEY,
  student_id         TEXT NOT NULL REFERENCES student(id) ON DELETE CASCADE,
  course_id          TEXT NOT NULL REFERENCES course(id),
  center_id          TEXT NOT NULL REFERENCES center(id),   -- center where the enrollment was made (audit / reporting)
  enrolled_at        TEXT NOT NULL,
  completed_lessons  INTEGER NOT NULL DEFAULT 0 CHECK (completed_lessons >= 0),
  UNIQUE (student_id, course_id)                             -- progress follows the learner, not the center
);
CREATE INDEX idx_enrollment_course ON enrollment(course_id);

CREATE TABLE learning_activity (                  -- one row per learning session / lesson event
  id             INTEGER PRIMARY KEY,
  enrollment_id  INTEGER NOT NULL REFERENCES enrollment(id) ON DELETE CASCADE,
  occurred_at    TEXT NOT NULL
);
CREATE INDEX idx_activity_enrollment_time ON learning_activity(enrollment_id, occurred_at);

-- ---------- Coaching (add-on) ----------
CREATE TABLE coach_nudge (                        -- "I reached out" log so coaches don't double-nudge
  id          INTEGER PRIMARY KEY,
  coach_id    TEXT NOT NULL REFERENCES coach(id),
  student_id  TEXT NOT NULL REFERENCES student(id) ON DELETE CASCADE,
  center_id   TEXT NOT NULL REFERENCES center(id),           -- nudges stay with the center that wrote them
  note        TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 500),
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_nudge_student ON coach_nudge(student_id, created_at);
