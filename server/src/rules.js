// Pure business rules. No database access here, so everything is unit-testable.
//
// catalog: Map<courseId, { id, title, totalLessons, skills: string[], prereqs: string[] }>
// enrollment: { courseId, completedLessons, enrolledAt, lastActivityAt|null }

export const DAY_MS = 24 * 60 * 60 * 1000;
export const AT_RISK_AFTER_DAYS = 3;   // inactive for MORE than 3 days => at-risk
export const ACTIVE_WINDOW_DAYS = 7;

// ---------- progress ----------

export function percentComplete(completedLessons, totalLessons) {
  return Math.min(100, Math.round((completedLessons / totalLessons) * 100));
}

export function isComplete(completedLessons, totalLessons) {
  return completedLessons >= totalLessons;
}

// Integer math avoids float traps like 0.8 * 15 = 12.000000000000002.
export function lessonsNeededForSkill(totalLessons) {
  return Math.ceil((totalLessons * 4) / 5);
}

export function earnsSkills(completedLessons, totalLessons) {
  return completedLessons * 5 >= totalLessons * 4; // >= 80%
}

export function completedCourseIds(enrollments, catalog) {
  return new Set(
    enrollments
      .filter((e) => isComplete(e.completedLessons, catalog.get(e.courseId).totalLessons))
      .map((e) => e.courseId),
  );
}

export function earnedSkills(enrollments, catalog) {
  const skills = new Set();
  for (const e of enrollments) {
    const c = catalog.get(e.courseId);
    if (earnsSkills(e.completedLessons, c.totalLessons)) c.skills.forEach((s) => skills.add(s));
  }
  return skills;
}

// ---------- activity ----------

export function lastTouchedAt(enrollment) {
  // A brand-new enrollment with no lessons yet counts from the enrollment date.
  const a = enrollment.lastActivityAt ? Date.parse(enrollment.lastActivityAt) : -Infinity;
  return new Date(Math.max(a, Date.parse(enrollment.enrolledAt)));
}

export function daysInactive(enrollment, asOf) {
  return Math.max(0, (asOf.getTime() - lastTouchedAt(enrollment).getTime()) / DAY_MS);
}

/** 'completed' | 'on-track' | 'at-risk' */
export function courseStatus(enrollment, course, asOf) {
  if (isComplete(enrollment.completedLessons, course.totalLessons)) return 'completed';
  return daysInactive(enrollment, asOf) > AT_RISK_AFTER_DAYS ? 'at-risk' : 'on-track';
}

export function localDate(date, timeZone) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function shiftDate(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Active days in the last 7 calendar days (today included), in the center's timezone.
 * Returns { count, days: [{ date, active }] } oldest first, so the UI can draw a strip.
 */
export function activeDays(activityTimestamps, asOf, timeZone) {
  const today = localDate(asOf, timeZone);
  const window = Array.from({ length: ACTIVE_WINDOW_DAYS }, (_, i) => shiftDate(today, i - (ACTIVE_WINDOW_DAYS - 1)));
  const activeSet = new Set(
    activityTimestamps
      .map((t) => new Date(t))
      .filter((d) => d.getTime() <= asOf.getTime())
      .map((d) => localDate(d, timeZone)),
  );
  const days = window.map((date) => ({ date, active: activeSet.has(date) }));
  return { count: days.filter((d) => d.active).length, days };
}

// ---------- eligibility & recommendation ----------

export function missingPrerequisites(course, completedIds) {
  return course.prereqs.filter((p) => !completedIds.has(p));
}

export function isEligible(course, completedIds) {
  return missingPrerequisites(course, completedIds).length === 0;
}

/** For each course: the set of courses that (transitively) require it. */
function dependentsClosure(catalog) {
  const direct = new Map([...catalog.keys()].map((id) => [id, []]));
  for (const c of catalog.values()) for (const p of c.prereqs) direct.get(p)?.push(c.id);
  const memo = new Map();
  const visit = (id, seen = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    const out = new Set();
    for (const d of direct.get(id) ?? []) {
      if (seen.has(d)) continue; // defensive against bad data cycles
      out.add(d);
      visit(d, new Set([...seen, id])).forEach((x) => out.add(x));
    }
    memo.set(id, out);
    return out;
  };
  for (const id of catalog.keys()) visit(id);
  return memo;
}

const titleList = (ids, catalog) => ids.map((id) => catalog.get(id).title).join(', ');

/**
 * Pick ONE next course.
 *  1. Only courses offered at the learner's center, not already enrolled, with all prerequisites complete.
 *  2. Must move a goal forward: teaches an unearned goal skill directly, or unlocks a course that does.
 *  3. Rank: direct goal matches > goal-courses it unlocks > shorter course > title.
 * When nothing qualifies, explain the next step instead of recommending noise.
 *
 * Returns { kind: 'recommend'|'blocked'|'keep-going'|'done'|'no-goals'|'none', courseId, reason }
 */
export function recommendNext({ catalog, enrollments, goals, offeredCourseIds }) {
  if (goals.length === 0) {
    return { kind: 'no-goals', courseId: null, reason: 'No goals set yet. Add a goal to get a recommendation.' };
  }
  const earned = earnedSkills(enrollments, catalog);
  const unearned = goals.filter((g) => !earned.has(g));
  if (unearned.length === 0) {
    return { kind: 'done', courseId: null, reason: 'Every goal skill is already earned. Time to set a new goal.' };
  }

  const completed = completedCourseIds(enrollments, catalog);
  const enrolled = new Set(enrollments.map((e) => e.courseId));
  const offered = new Set(offeredCourseIds);
  const dependents = dependentsClosure(catalog);
  const teachesGoal = (c) => c.skills.filter((s) => unearned.includes(s));

  const scored = [];
  for (const c of catalog.values()) {
    if (!offered.has(c.id) || enrolled.has(c.id) || !isEligible(c, completed)) continue;
    const direct = teachesGoal(c);
    const unlocks = [...dependents.get(c.id)].filter((d) => {
      const dc = catalog.get(d);
      return offered.has(d) && !enrolled.has(d) && teachesGoal(dc).length > 0;
    });
    if (direct.length === 0 && unlocks.length === 0) continue;
    scored.push({ c, direct, unlocks });
  }

  scored.sort(
    (a, b) =>
      b.direct.length - a.direct.length ||
      b.unlocks.length - a.unlocks.length ||
      a.c.totalLessons - b.c.totalLessons ||
      a.c.title.localeCompare(b.c.title),
  );

  if (scored.length > 0) {
    const { c, direct, unlocks } = scored[0];
    const parts = [];
    if (direct.length) parts.push(`Teaches ${direct.join(', ')}, which ${direct.length > 1 ? 'are' : 'is'} on your goal list.`);
    if (unlocks.length) parts.push(`Unlocks ${titleList(unlocks.slice(0, 2), catalog)}.`);
    parts.push(c.prereqs.length ? `Prerequisites done: ${titleList(c.prereqs, catalog)}.` : 'No prerequisites.');
    return { kind: 'recommend', courseId: c.id, reason: parts.join(' ') };
  }

  // Nothing new is eligible. If a goal course is already under way, finishing it is the next step.
  const inProgress = enrollments
    .map((e) => ({ e, c: catalog.get(e.courseId) }))
    .filter(({ c }) => teachesGoal(c).length > 0)
    .map(({ e, c }) => ({ c, left: lessonsNeededForSkill(c.totalLessons) - e.completedLessons }))
    .filter((x) => x.left > 0)
    .sort((a, b) => a.left - b.left)[0];
  if (inProgress) {
    return {
      kind: 'keep-going',
      courseId: null,
      reason: `No new course needed. ${inProgress.left} more lesson${inProgress.left === 1 ? '' : 's'} in ${inProgress.c.title} earns ${teachesGoal(inProgress.c).join(', ')}.`,
    };
  }

  // Otherwise say what is blocking the nearest goal course.
  const blocked = [...catalog.values()]
    .filter((c) => offered.has(c.id) && !enrolled.has(c.id) && teachesGoal(c).length > 0)
    .map((c) => ({ c, missing: missingPrerequisites(c, completed) }))
    .sort((a, b) => a.missing.length - b.missing.length || a.c.title.localeCompare(b.c.title))[0];
  if (blocked) {
    return {
      kind: 'blocked',
      courseId: null,
      reason: `Finish ${titleList(blocked.missing, catalog)} to unlock ${blocked.c.title} (${teachesGoal(blocked.c).join(', ')}).`,
    };
  }

  return { kind: 'none', courseId: null, reason: 'No course at this center teaches the remaining goals.' };
}

/** Add-on: per-goal gap. How far is the learner from each goal skill? */
export function goalGaps({ catalog, enrollments, goals }) {
  const earned = earnedSkills(enrollments, catalog);
  return goals.map((skill) => {
    if (earned.has(skill)) return { skill, earned: true, lessonsLeft: 0, viaCourseId: null };
    const options = enrollments
      .map((e) => ({ e, c: catalog.get(e.courseId) }))
      .filter(({ c }) => c.skills.includes(skill))
      .map(({ e, c }) => ({ courseId: c.id, left: lessonsNeededForSkill(c.totalLessons) - e.completedLessons }))
      .sort((a, b) => a.left - b.left);
    return options.length
      ? { skill, earned: false, lessonsLeft: options[0].left, viaCourseId: options[0].courseId }
      : { skill, earned: false, lessonsLeft: null, viaCourseId: null }; // not started
  });
}
