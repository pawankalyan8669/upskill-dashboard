// In-memory data store loaded from the JSON files in server/data/.
// No database: the JSON files are read once at startup. Writes (enroll, check-in, move)
// live in memory and reset when the API restarts. The seed files are never modified.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const SKILL_NAMES = { html: 'HTML', css: 'CSS', javascript: 'JavaScript', sql: 'SQL' };
const skillName = (slug) => SKILL_NAMES[slug] ?? slug.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const utc = (iso) => (iso ? new Date(iso).toISOString() : null); // keep every timestamp as UTC ISO-8601

export function createStore(dataDir = DATA_DIR) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
  const extras = read('extras.json');
  const tenancy = read('centers.json');
  const rawCourses = read('courses.json');
  const rawStudents = [...read('students.json'), ...extras.students];
  const rawEnrollments = [...read('enrollments.json'), ...extras.enrollments];
  const rawProgress = [...read('progress.json'), ...extras.progress];

  // totalLessons belongs to the course; take it from progress and check it is consistent.
  const totals = new Map();
  for (const p of rawProgress) {
    const known = totals.get(p.courseId);
    if (known && known !== p.totalLessons) throw new Error(`Inconsistent totalLessons for ${p.courseId}`);
    totals.set(p.courseId, p.totalLessons);
  }

  const centers = new Map(tenancy.centers.map((c) => [c.id, { id: c.id, name: c.name, timezone: c.timezone }]));
  const coaches = new Map(tenancy.coaches.map((c) => [c.id, { id: c.id, name: c.name, centerId: c.centerId }]));

  // Catalog: Map<courseId, { id, title, totalLessons, skills, prereqs }>, the shape rules.js expects.
  const catalog = new Map(
    rawCourses.map((c) => {
      const total = totals.get(c.id);
      if (!total) throw new Error(`No totalLessons for course ${c.id}`);
      return [c.id, { id: c.id, title: c.title, totalLessons: total, skills: [...c.skillsTaught].sort(), prereqs: [...c.prerequisites].sort() }];
    }),
  );
  for (const c of catalog.values()) {
    for (const p of c.prereqs) if (!catalog.has(p)) throw new Error(`Course ${c.id} has unknown prerequisite ${p}`);
  }

  const skills = new Map();
  for (const s of [...rawCourses.flatMap((c) => c.skillsTaught), ...rawStudents.flatMap((s) => s.goals)]) {
    skills.set(s, skillName(s));
  }

  const centerCourses = new Map(Object.entries(tenancy.centerCourses).map(([centerId, ids]) => [centerId, new Set(ids)]));
  const students = new Map(rawStudents.map((s) => [s.id, { id: s.id, name: s.name, goals: [...s.goals].sort() }]));
  const memberships = tenancy.memberships.map((m) => ({
    studentId: m.studentId,
    centerId: m.centerId,
    startedAt: utc(m.startedAt),
    endedAt: utc(m.endedAt),
  }));

  // Enrollment is recorded against the center the learner belonged to at enrollment time.
  const centerAt = (studentId, at) => {
    const t = Date.parse(at);
    const m =
      memberships.find((m) => m.studentId === studentId && Date.parse(m.startedAt) <= t && (!m.endedAt || t < Date.parse(m.endedAt))) ??
      memberships.find((m) => m.studentId === studentId && !m.endedAt);
    if (!m) throw new Error(`No center for ${studentId}`);
    return m.centerId;
  };

  let nextId = 1;
  const enrollments = [];
  const activity = [];
  for (const e of rawEnrollments) {
    const p = rawProgress.find((p) => p.studentId === e.studentId && p.courseId === e.courseId);
    const enrollment = {
      id: nextId++,
      studentId: e.studentId,
      courseId: e.courseId,
      centerId: centerAt(e.studentId, e.enrolledAt),
      enrolledAt: utc(e.enrolledAt),
      completedLessons: p?.completedLessons ?? 0,
    };
    enrollments.push(enrollment);
    if (p?.lastActiveAt) activity.push({ enrollmentId: enrollment.id, occurredAt: utc(p.lastActiveAt) });
  }
  for (const a of extras.activity) {
    const e = enrollments.find((e) => e.studentId === a.studentId && e.courseId === a.courseId);
    if (!e) throw new Error(`Activity for unknown enrollment ${a.studentId}:${a.courseId}`);
    activity.push({ enrollmentId: e.id, occurredAt: utc(a.at) });
  }

  return {
    centers,
    coaches,
    catalog,
    skills,
    centerCourses,
    students,
    memberships,
    enrollments,
    activity,
    nudges: [],
    nextId: () => nextId++,
  };
}
