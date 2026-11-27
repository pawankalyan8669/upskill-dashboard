// Rebuilds upskill.db from data/*.json. JSON is only an import format; the DB is the source of truth.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, createSchema, dropAll, tx, DB_PATH } from './db.js';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const utc = (iso) => (iso ? new Date(iso).toISOString() : null); // store every timestamp as UTC ISO-8601
const SKILL_NAMES = { html: 'HTML', css: 'CSS', javascript: 'JavaScript', sql: 'SQL' };
const skillName = (slug) => SKILL_NAMES[slug] ?? slug.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function seed(db) {
  const extras = read('extras.json');
  const tenancy = read('centers.json');
  const courses = read('courses.json');
  const students = [...read('students.json'), ...extras.students];
  const enrollments = [...read('enrollments.json'), ...extras.enrollments];
  const progress = [...read('progress.json'), ...extras.progress];

  // totalLessons lives on the course, not on each progress row. Take it from progress and check it is consistent.
  const totals = new Map(courses.filter((c) => c.totalLessons).map((c) => [c.id, c.totalLessons]));
  for (const p of progress) {
    const known = totals.get(p.courseId);
    if (known && known !== p.totalLessons) throw new Error(`Inconsistent totalLessons for ${p.courseId}`);
    totals.set(p.courseId, p.totalLessons);
  }

  createSchema(db);
  tx(db, () => {
    const ins = (sql) => db.prepare(sql);
    const center = ins('INSERT INTO center (id, name, timezone) VALUES (?, ?, ?)');
    tenancy.centers.forEach((c) => center.run(c.id, c.name, c.timezone));
    const coach = ins('INSERT INTO coach (id, name, center_id) VALUES (?, ?, ?)');
    tenancy.coaches.forEach((c) => coach.run(c.id, c.name, c.centerId));

    const skills = new Set([...courses.flatMap((c) => c.skillsTaught), ...students.flatMap((s) => s.goals)]);
    const skill = ins('INSERT INTO skill (id, name) VALUES (?, ?)');
    skills.forEach((s) => skill.run(s, skillName(s)));

    const course = ins('INSERT INTO course (id, title, total_lessons) VALUES (?, ?, ?)');
    const courseSkill = ins('INSERT INTO course_skill (course_id, skill_id) VALUES (?, ?)');
    const prereq = ins('INSERT INTO course_prerequisite (course_id, prerequisite_id) VALUES (?, ?)');
    for (const c of courses) {
      const total = totals.get(c.id);
      if (!total) throw new Error(`No totalLessons for course ${c.id}`);
      course.run(c.id, c.title, total);
    }
    for (const c of courses) {
      c.skillsTaught.forEach((s) => courseSkill.run(c.id, s));
      c.prerequisites.forEach((p) => prereq.run(c.id, p));
    }
    const centerCourse = ins('INSERT INTO center_course (center_id, course_id) VALUES (?, ?)');
    for (const [centerId, ids] of Object.entries(tenancy.centerCourses)) ids.forEach((id) => centerCourse.run(centerId, id));

    const student = ins('INSERT INTO student (id, name) VALUES (?, ?)');
    const goal = ins('INSERT INTO student_goal (student_id, skill_id) VALUES (?, ?)');
    for (const s of students) {
      student.run(s.id, s.name);
      s.goals.forEach((g) => goal.run(s.id, g));
    }
    const membership = ins('INSERT INTO student_center_membership (student_id, center_id, started_at, ended_at) VALUES (?, ?, ?, ?)');
    tenancy.memberships.forEach((m) => membership.run(m.studentId, m.centerId, utc(m.startedAt), utc(m.endedAt)));

    // Enrollment is recorded against the center the learner belonged to at enrollment time.
    const centerAt = (studentId, at) => {
      const t = Date.parse(at);
      const m = tenancy.memberships.find(
        (m) => m.studentId === studentId && Date.parse(m.startedAt) <= t && (!m.endedAt || t < Date.parse(m.endedAt)),
      ) ?? tenancy.memberships.find((m) => m.studentId === studentId && !m.endedAt);
      if (!m) throw new Error(`No center for ${studentId}`);
      return m.centerId;
    };
    const enroll = ins(
      'INSERT INTO enrollment (student_id, course_id, center_id, enrolled_at, completed_lessons) VALUES (?, ?, ?, ?, ?) RETURNING id',
    );
    const activity = ins('INSERT INTO learning_activity (enrollment_id, occurred_at) VALUES (?, ?)');
    const enrollmentIds = new Map();
    for (const e of enrollments) {
      const p = progress.find((p) => p.studentId === e.studentId && p.courseId === e.courseId);
      const { id } = enroll.get(e.studentId, e.courseId, centerAt(e.studentId, e.enrolledAt), utc(e.enrolledAt), p?.completedLessons ?? 0);
      enrollmentIds.set(`${e.studentId}:${e.courseId}`, id);
      if (p?.lastActiveAt) activity.run(id, utc(p.lastActiveAt));
    }
    for (const a of extras.activity) {
      const id = enrollmentIds.get(`${a.studentId}:${a.courseId}`);
      if (!id) throw new Error(`Activity for unknown enrollment ${a.studentId}:${a.courseId}`);
      activity.run(id, utc(a.at));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = openDb();
  dropAll(db);
  seed(db);
  const count = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  console.log(
    `Seeded ${DB_PATH}: ${count('center')} centers, ${count('student')} students, ${count('course')} courses, ${count('enrollment')} enrollments`,
  );
  db.close();
}
