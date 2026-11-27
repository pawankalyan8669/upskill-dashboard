// Reads + view assembly over the in-memory store. Every student lookup is scoped to a center,
// so a coach can only ever read learners whose CURRENT membership is in the coach's center.
import * as rules from './rules.js';

const byName = (a, b) => a.name.localeCompare(b.name);

export const listCoaches = (store) =>
  [...store.coaches.values()]
    .map((k) => ({ id: k.id, name: k.name, centerId: k.centerId, centerName: store.centers.get(k.centerId).name }))
    .sort((a, b) => a.centerName.localeCompare(b.centerName) || a.name.localeCompare(b.name));

export function getCoach(store, id) {
  const k = store.coaches.get(id);
  if (!k) return null;
  const c = store.centers.get(k.centerId);
  return { id: k.id, name: k.name, centerId: c.id, centerName: c.name, timezone: c.timezone };
}

export const getCenter = (store, id) => store.centers.get(id) ?? null;

export const currentMembership = (store, studentId) => store.memberships.find((m) => m.studentId === studentId && !m.endedAt);

export const isStudentInCenter = (store, studentId, centerId) => currentMembership(store, studentId)?.centerId === centerId;

const studentIdsInCenter = (store, centerId) =>
  store.memberships
    .filter((m) => !m.endedAt && m.centerId === centerId)
    .map((m) => store.students.get(m.studentId))
    .sort(byName)
    .map((s) => s.id);

/** A learner's enrollments with their last activity, shaped for rules.js. */
export function enrollmentsFor(store, studentId) {
  return store.enrollments
    .filter((e) => e.studentId === studentId)
    .sort((a, b) => a.enrolledAt.localeCompare(b.enrolledAt))
    .map((e) => {
      const times = store.activity.filter((a) => a.enrollmentId === e.id).map((a) => a.occurredAt);
      return {
        id: e.id,
        courseId: e.courseId,
        enrolledAt: e.enrolledAt,
        completedLessons: e.completedLessons,
        lastActivityAt: times.length ? times.sort().at(-1) : null,
      };
    });
}

function activityFor(store, studentId) {
  const ids = new Set(store.enrollments.filter((e) => e.studentId === studentId).map((e) => e.id));
  return store.activity.filter((a) => ids.has(a.enrollmentId)).map((a) => a.occurredAt);
}

function nudgesFor(store, studentId, centerId) {
  return store.nudges
    .filter((n) => n.studentId === studentId && n.centerId === centerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .slice(0, 5)
    .map((n) => ({ id: n.id, note: n.note, createdAt: n.createdAt, coachName: store.coaches.get(n.coachId).name }));
}

/** Full learner view used by the dashboard. */
export function buildStudentView(store, studentId, center, asOf) {
  const { catalog } = store;
  const student = store.students.get(studentId);
  const goals = student.goals;
  const enrollments = enrollmentsFor(store, studentId);
  const offeredCourseIds = [...(store.centerCourses.get(center.id) ?? [])];
  const nudges = nudgesFor(store, studentId, center.id);
  const earned = rules.earnedSkills(enrollments, catalog);
  const completed = rules.completedCourseIds(enrollments, catalog);
  const skillName = (id) => store.skills.get(id) ?? id;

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
    activeDays: rules.activeDays(activityFor(store, studentId), asOf, center.timezone),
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

export function rosterForCenter(store, center, asOf) {
  const order = { 'at-risk': 0, 'no-active-course': 1, 'on-track': 2 };
  return studentIdsInCenter(store, center.id)
    .map((id) => summarize(buildStudentView(store, id, center, asOf)))
    .sort(
      (a, b) =>
        order[a.status] - order[b.status] || (b.maxDaysInactive ?? 0) - (a.maxDaysInactive ?? 0) || a.name.localeCompare(b.name),
    );
}
