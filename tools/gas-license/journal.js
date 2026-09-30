/**
 * The local journal of issued licences (10.3): a SQLite file on the seller's
 * computer. Its tables are a subset of 10.1, so the data moves to the
 * licence server in stage 3 without reshaping.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS licenses (
  license_id      TEXT PRIMARY KEY,
  customer_id     TEXT NOT NULL,
  customer_name   TEXT NOT NULL,
  plan            TEXT NOT NULL,
  activation_mode TEXT NOT NULL,
  seats           INTEGER NOT NULL,
  edition         TEXT NOT NULL DEFAULT '',
  features        TEXT NOT NULL DEFAULT '[]',
  paid_until      TEXT,
  grace_days      INTEGER NOT NULL,
  max_version     TEXT,
  license_key     TEXT,
  status          TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activations (
  activation_id    TEXT PRIMARY KEY,
  license_id       TEXT NOT NULL REFERENCES licenses (license_id),
  device_name      TEXT NOT NULL,
  device_pubkey    TEXT NOT NULL,
  fp               TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'ACTIVE',
  current_revision INTEGER NOT NULL,
  last_counter     INTEGER NOT NULL DEFAULT 0,
  first_seen       TEXT NOT NULL,
  last_seen        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS issued_files (
  license_id    TEXT NOT NULL,
  activation_id TEXT NOT NULL,
  revision      INTEGER NOT NULL,
  kind          TEXT NOT NULL,
  issued_at     TEXT NOT NULL,
  paid_until    TEXT,
  lease_until   TEXT,
  sha256        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  at      TEXT NOT NULL,
  action  TEXT NOT NULL,
  details TEXT NOT NULL
);
`;

export function openJournal(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

export function logEvent(db, action, details) {
  db.prepare('INSERT INTO events (at, action, details) VALUES (?, ?, ?)')
    .run(new Date().toISOString(), action, JSON.stringify(details));
}

export function nextLicenseSequence(db, year) {
  const row = db.prepare("SELECT count(*) AS n FROM licenses WHERE license_id LIKE ?").get(`GAS-${year}-%`);
  return Number(row.n) + 1;
}
