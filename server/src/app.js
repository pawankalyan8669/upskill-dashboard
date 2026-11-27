import express from 'express';
import cors from 'cors';
import { tx } from './db.js';
import * as repo from './repo.js';
import * as rules from './rules.js';
import { now, isDemoClock } from './clock.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createApp(db) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  // Optional artificial latency so loading states can be checked: SLOW_MS=800 npm run dev
  const slow = Number(process.env.SLOW_MS ?? 0);
  if (slow > 0) app.use((_req, _res, next) => setTimeout(next, slow));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // Who can sign in. Stand-in for real auth (see README).
  app.get('/api/coaches', (_req, res) => res.json(repo.listCoaches(db)));

  // ---- everything below is scoped to the signed-in coach's center ----
  app.use('/api', (req, _res, next) => {
    const coachId = req.get('X-Coach-Id');
    if (!coachId) throw new HttpError(401, 'Missing X-Coach-Id header');
    const coach = repo.getCoach(db, coachId);
    if (!coach) throw new HttpError(401, 'Unknown coach');
    req.coach = coach;
    req.center = { id: coach.centerId, name: coach.centerName, timezone: coach.timezone };
    req.asOf = now();
    next();
  });

  const requireStudent = (req) => {
    // 404, not 403: a coach should not learn that a learner exists in another center.
    if (!repo.isStudentInCenter(db, req.params.id, req.center.id)) throw new HttpError(404, 'Student not found in your center');
  };
  const view = (req) => repo.buildStudentView(db, req.params.id, req.center, repo.loadCatalog(db), req.asOf);

  app.get('/api/me', (req, res) => {
    res.json({
      coach: { id: req.coach.id, name: req.coach.name },
      center: { id: req.center.id, name: req.center.name, timezone: req.center.timezone },
      asOf: req.asOf.toISOString(),
      demoClock: isDemoClock(),
      rules: { atRiskAfterDays: rules.AT_RISK_AFTER_DAYS, skillEarnedAtPercent: 80 },
    });
  });

  app.get('/api/students', (req, res) => {
    res.json(repo.rosterForCenter(db, req.center, repo.loadCatalog(db), req.asOf));
  });

  app.get('/api/students/:id', (req, res) => {
    requireStudent(req);
    res.json(view(req));
  });

  app.post('/api/students/:id/enrollments', (req, res) => {
    requireStudent(req);
    const courseId = req.body?.courseId;
    if (typeof courseId !== 'string') throw new HttpError(400, 'courseId is required');

    tx(db, () => {
      const catalog = repo.loadCatalog(db);
      const course = catalog.get(courseId);
      if (!course) throw new HttpError(404, 'Course not found');
      const offered = db.prepare('SELECT 1 FROM center_course WHERE center_id = ? AND course_id = ?').get(req.center.id, courseId);
      if (!offered) throw new HttpError(422, `${course.title} is not offered at ${req.center.name}`);
      const existing = db.prepare('SELECT 1 FROM enrollment WHERE student_id = ? AND course_id = ?').get(req.params.id, courseId);
      if (existing) throw new HttpError(409, `Already enrolled in ${course.title}`);

      const completed = new Set(
        db
          .prepare(
            `SELECT e.course_id FROM enrollment e JOIN course c ON c.id = e.course_id
             WHERE e.student_id = ? AND e.completed_lessons >= c.total_lessons`,
          )
          .all(req.params.id)
          .map((r) => r.course_id),
      );
      const missing = rules.missingPrerequisites(course, completed);
      if (missing.length) {
        throw new HttpError(422, `Not eligible: finish ${missing.map((id) => catalog.get(id).title).join(', ')} first`);
      }
      db.prepare('INSERT INTO enrollment (student_id, course_id, center_id, enrolled_at) VALUES (?, ?, ?, ?)').run(
        req.params.id,
        courseId,
        req.center.id,
        req.asOf.toISOString(),
      );
    });
    res.status(201).json(view(req));
  });

  // Add-on: nudge log.
  app.post('/api/students/:id/nudges', (req, res) => {
    requireStudent(req);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (!note || note.length > 500) throw new HttpError(400, 'Note must be 1-500 characters');
    db.prepare('INSERT INTO coach_nudge (coach_id, student_id, center_id, note, created_at) VALUES (?, ?, ?, ?, ?)').run(
      req.coach.id,
      req.params.id,
      req.center.id,
      note,
      req.asOf.toISOString(),
    );
    res.status(201).json(view(req));
  });

  // Multi-center: move a learner. API only (no UI), the current center's coach hands them over.
  app.post('/api/students/:id/move', (req, res) => {
    requireStudent(req);
    const target = repo.getCenter(db, req.body?.centerId);
    if (!target) throw new HttpError(404, 'Target center not found');
    if (target.id === req.center.id) throw new HttpError(409, 'Learner is already in this center');
    const at = req.asOf.toISOString();
    tx(db, () => {
      db.prepare('UPDATE student_center_membership SET ended_at = ? WHERE student_id = ? AND ended_at IS NULL').run(at, req.params.id);
      db.prepare('INSERT INTO student_center_membership (student_id, center_id, started_at) VALUES (?, ?, ?)').run(req.params.id, target.id, at);
    });
    res.json({ studentId: req.params.id, centerId: target.id, movedAt: at });
  });

  app.use('/api', (_req, _res) => {
    throw new HttpError(404, 'Not found');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : err.message });
  });

  return app;
}
