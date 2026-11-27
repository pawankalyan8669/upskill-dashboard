# upskill-dashboard

Internal learning dashboard for coaches: who is on track, who is at risk, and what each learner should take next.

> Work in progress. The full README (setup, schema, rules, add-ons, multi-center design) is coming.

- `server/` – Node + Express API with SQLite (built into Node 22, nothing to install)
  - `src/schema.sql` – normalized database schema
  - `src/seed.js` – loads `data/*.json` into the database (`npm run seed`)
- `src/` – React frontend (Vite)
