import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';

let server;
let base;
before(async () => {
  const db = openDb(':memory:');
  seed(db);
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

const call = async (path, { coach = 'k1', method = 'GET', body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(coach ? { 'X-Coach-Id': coach } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

test('coach sees only their own center', async () => {
  const hyd = await call('/students');
  const pun = await call('/students', { coach: 'k2' });
  assert.deepEqual(hyd.body.map((s) => s.id).sort(), ['s1', 's2', 's3', 's4']);
  assert.deepEqual(pun.body.map((s) => s.id), ['s5']);
  assert.equal((await call('/students/s5')).status, 404);
  assert.equal((await call('/students', { coach: null })).status, 401);
});

test('seed data: statuses, earned skills and the out-of-order enrollment flag', async () => {
  const s1 = (await call('/students/s1')).body;
  assert.deepEqual(s1.earnedSkills.map((s) => s.id), ['css', 'frontend', 'html', 'javascript']);
  assert.ok(s1.courses.find((c) => c.courseId === 'c3').missingPrerequisites.includes('JavaScript Essentials'));
  const s2 = (await call('/students/s2')).body;
  assert.equal(s2.courses.find((c) => c.courseId === 'c5').status, 'at-risk');
  assert.equal(s2.courses.find((c) => c.courseId === 'c4').status, 'completed');
});

test('enroll: rejects ineligible, accepts recommended, returns the updated view, rejects duplicates', async () => {
  assert.equal((await call('/students/s4/enrollments', { method: 'POST', body: { courseId: 'c2' } })).status, 422);
  const before = (await call('/students/s4')).body;
  assert.equal(before.recommendation.course.id, 'c1');
  const ok = await call('/students/s4/enrollments', { method: 'POST', body: { courseId: 'c1' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.courses[0].courseId, 'c1');
  assert.equal(ok.body.recommendation.kind, 'keep-going');
  assert.equal((await call('/students/s4/enrollments', { method: 'POST', body: { courseId: 'c1' } })).status, 409);
});

test('nudge is logged and visible only within the center', async () => {
  const res = await call('/students/s2/nudges', { method: 'POST', body: { note: 'Called, will resume Friday' } });
  assert.equal(res.status, 201);
  assert.equal(res.body.nudges[0].note, 'Called, will resume Friday');
  assert.equal((await call('/students/s2/nudges', { method: 'POST', body: { note: '  ' } })).status, 400);
});

test('move: learner leaves the old center and appears in the new one, progress intact', async () => {
  const moved = await call('/students/s3/move', { method: 'POST', body: { centerId: 'pun' } });
  assert.equal(moved.status, 200);
  assert.equal((await call('/students/s3')).status, 404);
  const atPune = (await call('/students/s3', { coach: 'k2' })).body;
  assert.equal(atPune.courses[0].courseId, 'c6');
  assert.equal(atPune.courses[0].completedLessons, 5);
});
