// Queries + view assembly. Every student lookup is scoped to a center, so a coach
// can only ever read learners whose CURRENT membership is in the coach's center.
import * as rules from './rules.js';

export function loadCatalog(db) {
  const catalog = new Map();
  for (const c of db.prepare('SELECT id, title, total_lessons FROM course ORDER BY id').all()) {
    catalog.set(c.id, { id: c.id, title: c.title, totalLessons: c.total_lessons, skills: [], prereqs: [] });
  }
  for (const r of db.prepare('SELECT course_id, skill_id FROM course_skill ORDER BY skill_id').all()) {
    catalog.get(r.course_id).skills.push(r.skill_id);
  }
  for (const r of db.prepare('SELECT course_id, prerequisite_id FROM course_prerequisite ORDER BY prerequisite_id').all()) {
    catalog.get(r.course_id).prereqs.push(r.prerequisite_id);
  }
  return catalog;
}

export const listCoaches = (db) =>
  db
    .prepare(
      `SELECT k.id, k.name, c.id AS centerId, c.name AS centerName
       FROM coach k JOIN center c ON c.id = k.center_id ORDER BY c.name, k.name`,
    )
    .all()
    .map((r) => ({ ...r }));

export const getCoach = (db, id) =>
  db
    .prepare(
      `SELECT k.id, k.name, c.id AS centerId, c.name AS centerName, c.timezone
       FROM coach k JOIN center c ON c.id = k.center_id WHERE k.id = ?`,
    )
    .get(id);

export const listCenters = (db) => db.prepare('SELECT id, name FROM center ORDER BY name').all().map((r) => ({ ...r }));

export const getCenter = (db, id) => db.prepare('SELECT id, name, timezone FROM center WHERE id = ?').get(id);

function studentIdsInCenter(db, centerId) {
  return db
    .prepare(
      `SELECT s.id FROM student s
       JOIN student_center_membership m ON m.student_id = s.id AND m.ended_at IS NULL
       WHERE m.center_id = ? ORDER BY s.name`,
    )
    .all(centerId)
    .map((r) => r.id);
}

export function isStudentInCenter(db, studentId, centerId) {
  return !!db
    .prepare('SELECT 1 FROM student_center_membership WHERE student_id = ? AND center_id = ? AND ended_at IS NULL')
    .get(studentId, centerId);
}

function loadStudentData(db, studentId, centerId) {
  const student = db.prepare('SELECT id, name FROM student WHERE id = ?').get(studentId);
  const goals = db.prepare('SELECT skill_id FROM student_goal WHERE student_id = ? ORDER BY skill_id').all(studentId).map((r) => r.skill_id);
  const enrollments = db
    .prepare(
      `SELECT e.id, e.course_id, e.enrolled_at, e.completed_lessons, MAX(a.occurred_at) AS last_activity_at
       FROM enrollment e LEFT JOIN learning_activity a ON a.enrollment_id = e.id
       WHERE e.student_id = ? GROUP BY e.id ORDER BY e.enrolled_at`,
    )
    .all(studentId)
    .map((r) => ({
      id: r.id,
      courseId: r.course_id,
      enrolledAt: r.enrolled_at,
      completedLessons: r.completed_lessons,
      lastActivityAt: r.last_activity_at,
    }));
  const activity = db
    .prepare(
      `SELECT a.occurred_at FROM learning_activity a JOIN enrollment e ON e.id = a.enrollment_id
       WHERE e.student_id = ?`,
    )
    .all(studentId)
    .map((r) => r.occurred_at);
  const offeredCourseIds = db.prepare('SELECT course_id FROM center_course WHERE center_id = ?').all(centerId).map((r) => r.course_id);
  const nudges = db
    .prepare(
      `SELECT n.id, n.note, n.created_at, k.name AS coach_name FROM coach_nudge n JOIN coach k ON k.id = n.coach_id
       WHERE n.student_id = ? AND n.center_id = ? ORDER BY n.created_at DESC LIMIT 5`,
    )
    .all(studentId, centerId)
    .map((r) => ({ id: r.id, note: r.note, createdAt: r.created_at, coachName: r.coach_name }));
  return { student, goals, enrollments, activity, offeredCourseIds, nudges };
}

/** Full learner view used by the dashboard. */
export function buildStudentView(db, studentId, center, catalog, asOf) {
  const { student, goals, enrollments, activity, offeredCourseIds, nudges } = loadStudentData(db, studentId, center.id);
  const earned = rules.earnedSkills(enrollments, catalog);
  const completed = rules.completedCourseIds(enrollments, catalog);
  const skillName = (id) => db.prepare('SELECT name FROM skill WHERE id = ?').get(id)?.name ?? id;

  const courses = enrollments.map((e) => {
    const c = catalog.get(e.courseId);
    const status = rules.courseStatus(e, c, asOf);
    return {
      courseId: c.id,
      title: c.title,
      skills: c.skills,
      completedLessons: e.completedLessons,
      totalLessons: c.totalLessons,
      percent: rules.percentComplete(e.completedLessons, c.totalLessons),
      skillsEarned: rules.earnsSkills(e.completedLessons, c.totalLessons),
      status,
      enrolledAt: e.enrolledAt,
      lastActiveAt: rules.lastTouchedAt(e).toISOString(),
      daysInactive: Math.floor(rules.daysInactive(e, asOf)),
      // Coach flag: learner was enrolled before finishing a prerequisite (true for s1 in the seed data).
      missingPrerequisites: status === 'completed' ? [] : rules.missingPrerequisites(c, completed).map((id) => catalog.get(id).title),
    };
  });
  // At-risk first, then on-track, then completed, so the problem is on top.
  const order = { 'at-risk': 0, 'on-track': 1, completed: 2 };
  courses.sort((a, b) => order[a.status] - order[b.status] || b.daysInactive - a.daysInactive);

  const rec = rules.recommendNext({ catalog, enrollments, goals, offeredCourseIds });
  const recCourse = rec.courseId ? catalog.get(rec.courseId) : null;

  return {
    id: student.id,
    name: student.name,
    center: { id: center.id, name: center.name },
    goals: rules.goalGaps({ catalog, enrollments, goals }).map((g) => ({
      ...g,
      name: skillName(g.skill),
      viaCourseTitle: g.viaCourseId ? catalog.get(g.viaCourseId).title : null,
    })),
    earnedSkills: [...earned].sort().map((id) => ({ id, name: skillName(id) })),
    activeDays: rules.activeDays(activity, asOf, center.timezone),
    courses,
    recommendation: {
      kind: rec.kind,
      reason: rec.reason,
      course: recCourse
        ? { id: recCourse.id, title: recCourse.title, skills: recCourse.skills, totalLessons: recCourse.totalLessons }
        : null,
    },
    nudges,
  };
}

/** Triage summary for the coach roster. Derived from the same view, so the two never disagree. */
export function summarize(view) {
  const active = view.courses.filter((c) => c.status !== 'completed');
  const atRisk = active.filter((c) => c.status === 'at-risk');
  const status = atRisk.length ? 'at-risk' : active.length ? 'on-track' : 'no-active-course';
  return {
    id: view.id,
    name: view.name,
    status,
    atRiskCourses: atRisk.map((c) => c.title),
    maxDaysInactive: active.length ? Math.max(...active.map((c) => c.daysInactive)) : null,
    activeDays7: view.activeDays.count,
    goalsEarned: view.goals.filter((g) => g.earned).length,
    goalsTotal: view.goals.length,
    lastNudgeAt: view.nudges[0]?.createdAt ?? null,
  };
}

export function rosterForCenter(db, center, catalog, asOf) {
  const order = { 'at-risk': 0, 'no-active-course': 1, 'on-track': 2 };
  return studentIdsInCenter(db, center.id)
    .map((id) => summarize(buildStudentView(db, id, center, catalog, asOf)))
    .sort((a, b) => order[a.status] - order[b.status] || (b.maxDaysInactive ?? 0) - (a.maxDaysInactive ?? 0) || a.name.localeCompare(b.name));
}
