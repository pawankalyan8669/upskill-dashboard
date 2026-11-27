import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../src/rules.js';

const course = (id, totalLessons, skills, prereqs = [], title = id) => [id, { id, title, totalLessons, skills, prereqs }];
const catalog = new Map([
  course('c1', 12, ['html', 'css', 'frontend'], [], 'Web Foundations'),
  course('c2', 12, ['javascript', 'frontend'], ['c1'], 'JavaScript Essentials'),
  course('c3', 16, ['react', 'frontend'], ['c2'], 'React Basics'),
  course('c4', 10, ['sql', 'data'], [], 'SQL Fundamentals'),
  course('c5', 12, ['dashboards', 'sql'], ['c4'], 'Building Dashboards'),
  course('c6', 10, ['user-research', 'product'], [], 'User Research 101'),
]);
const enr = (courseId, completedLessons, lastActivityAt = '2026-10-05T00:00:00Z', enrolledAt = '2026-09-01T00:00:00Z') => ({
  courseId,
  completedLessons,
  lastActivityAt,
  enrolledAt,
});
const asOf = new Date('2026-10-06T06:30:00Z');
const all = [...catalog.keys()];

test('skill is earned at exactly 80%, not below', () => {
  assert.equal(r.earnsSkills(8, 10), true);
  assert.equal(r.earnsSkills(7, 10), false);
  assert.equal(r.earnsSkills(10, 12), true); // 83%
  assert.equal(r.earnsSkills(9, 12), false); // 75%
  assert.equal(r.lessonsNeededForSkill(15), 12); // no float drift (0.8 * 15 = 12.000000000000002)
  assert.deepEqual([...r.earnedSkills([enr('c2', 10)], catalog)].sort(), ['frontend', 'javascript']);
});

test('at-risk only when inactive MORE than 3 days; completed courses are never at-risk', () => {
  const c = catalog.get('c3');
  assert.equal(r.courseStatus(enr('c3', 4, '2026-10-03T06:30:00Z'), c, asOf), 'on-track'); // exactly 3 days
  assert.equal(r.courseStatus(enr('c3', 4, '2026-10-03T06:29:00Z'), c, asOf), 'at-risk');
  assert.equal(r.courseStatus(enr('c3', 16, '2026-01-01T00:00:00Z'), c, asOf), 'completed');
});

test('new enrollment with no activity counts from enrolledAt', () => {
  assert.equal(r.courseStatus(enr('c1', 0, null, '2026-10-05T00:00:00Z'), catalog.get('c1'), asOf), 'on-track');
  assert.equal(r.courseStatus(enr('c1', 0, null, '2026-09-01T00:00:00Z'), catalog.get('c1'), asOf), 'at-risk');
});

test('active days: distinct local days in the last 7 (today included), in the center timezone', () => {
  const ts = [
    '2026-10-05T18:00:00Z', // 2026-10-05 23:30 IST
    '2026-10-05T19:00:00Z', // 2026-10-06 00:30 IST, a different day in IST
    '2026-10-05T20:00:00Z', // same IST day as above
    '2026-09-29T19:00:00Z', // 2026-09-30 IST, first day of the window
    '2026-09-29T17:00:00Z', // 2026-09-29 IST, outside the window
    '2026-10-07T00:00:00Z', // future, ignored
  ];
  const out = r.activeDays(ts, asOf, 'Asia/Kolkata');
  assert.equal(out.days.length, 7);
  assert.equal(out.days[0].date, '2026-09-30');
  assert.equal(out.days[6].date, '2026-10-06');
  assert.equal(out.count, 3);
});

test('eligibility requires ALL prerequisites complete (100%), not just 80%', () => {
  const completed = r.completedCourseIds([enr('c1', 12), enr('c2', 10)], catalog);
  assert.equal(r.isEligible(catalog.get('c2'), completed), true);
  assert.equal(r.isEligible(catalog.get('c3'), completed), false);
});

test('recommends an eligible goal course with a reason', () => {
  const rec = r.recommendNext({ catalog, enrollments: [], goals: ['frontend'], offeredCourseIds: all });
  assert.equal(rec.kind, 'recommend');
  assert.equal(rec.courseId, 'c1'); // the only eligible frontend course
  assert.match(rec.reason, /frontend/);
});

test('never recommends a locked course; recommends the unlocking course or explains the blocker', () => {
  // dashboards goal: Building Dashboards is locked, SQL Fundamentals unlocks it.
  const rec = r.recommendNext({ catalog, enrollments: [], goals: ['dashboards'], offeredCourseIds: all });
  assert.equal(rec.courseId, 'c4');
  assert.match(rec.reason, /Unlocks Building Dashboards/);

  const rec2 = r.recommendNext({ catalog, enrollments: [enr('c4', 5)], goals: ['dashboards'], offeredCourseIds: all });
  assert.equal(rec2.kind, 'blocked');
  assert.equal(rec2.courseId, null);
  assert.match(rec2.reason, /Finish SQL Fundamentals/);
});

test('respects center offering, in-progress goals, earned goals and no goals', () => {
  assert.equal(r.recommendNext({ catalog, enrollments: [], goals: ['frontend'], offeredCourseIds: ['c4'] }).kind, 'none');
  assert.equal(r.recommendNext({ catalog, enrollments: [enr('c3', 4)], goals: ['react'], offeredCourseIds: all }).kind, 'keep-going');
  assert.equal(r.recommendNext({ catalog, enrollments: [enr('c6', 8)], goals: ['product'], offeredCourseIds: all }).kind, 'done');
  assert.equal(r.recommendNext({ catalog, enrollments: [], goals: [], offeredCourseIds: all }).kind, 'no-goals');
});

test('goal gaps report lessons left to reach 80%', () => {
  const gaps = r.goalGaps({ catalog, enrollments: [enr('c3', 4)], goals: ['react', 'sql'] });
  assert.deepEqual(
    gaps.map((g) => [g.skill, g.lessonsLeft]),
    [
      ['react', 9],
      ['sql', null],
    ],
  );
});
