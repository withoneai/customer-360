import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";

const dbPath = fileURLToPath(new URL("../warehouse.db", import.meta.url));
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id         TEXT PRIMARY KEY,
    email      TEXT,
    name       TEXT,
    created_at INTEGER,
    synced_at  INTEGER
  );

  CREATE TABLE IF NOT EXISTS charges (
    id          TEXT PRIMARY KEY,
    customer_id TEXT,
    amount      INTEGER,
    currency    TEXT,
    status      TEXT,
    created_at  INTEGER,
    description TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_charges_customer ON charges (customer_id);

  CREATE TABLE IF NOT EXISTS touchpoints (
    customer_id        TEXT PRIMARY KEY,
    last_email_at      INTEGER,
    last_email_subject TEXT,
    last_meeting_at    INTEGER,
    last_meeting_title TEXT,
    next_meeting_at    INTEGER,
    next_meeting_title TEXT,
    enriched_at        INTEGER
  );
`);

export interface CustomerRow {
  id: string;
  email: string | null;
  name: string | null;
  created_at: number | null;
}

export interface ChargeRow {
  id: string;
  customer_id: string | null;
  amount: number;
  currency: string;
  status: string;
  created_at: number;
  description: string | null;
}

export interface TouchpointData {
  lastEmailAt: number | null;
  lastEmailSubject: string | null;
  lastMeetingAt: number | null;
  lastMeetingTitle: string | null;
  nextMeetingAt: number | null;
  nextMeetingTitle: string | null;
}

const insertCustomer = db.prepare(`
  INSERT INTO customers (id, email, name, created_at, synced_at)
  VALUES (@id, @email, @name, @created_at, unixepoch())
  ON CONFLICT (id) DO UPDATE SET
    email = excluded.email, name = excluded.name,
    created_at = excluded.created_at, synced_at = excluded.synced_at
`);

export const upsertCustomers = db.transaction((rows: CustomerRow[]) => {
  for (const row of rows) insertCustomer.run(row);
});

const insertCharge = db.prepare(`
  INSERT INTO charges (id, customer_id, amount, currency, status, created_at, description)
  VALUES (@id, @customer_id, @amount, @currency, @status, @created_at, @description)
  ON CONFLICT (id) DO UPDATE SET status = excluded.status
`);

export const upsertCharges = db.transaction((rows: ChargeRow[]) => {
  for (const row of rows) insertCharge.run(row);
});

export function saveTouchpoints(customerId: string, t: TouchpointData): void {
  db.prepare(`
    INSERT INTO touchpoints
      (customer_id, last_email_at, last_email_subject, last_meeting_at,
       last_meeting_title, next_meeting_at, next_meeting_title, enriched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, unixepoch())
    ON CONFLICT (customer_id) DO UPDATE SET
      last_email_at = excluded.last_email_at,
      last_email_subject = excluded.last_email_subject,
      last_meeting_at = excluded.last_meeting_at,
      last_meeting_title = excluded.last_meeting_title,
      next_meeting_at = excluded.next_meeting_at,
      next_meeting_title = excluded.next_meeting_title,
      enriched_at = excluded.enriched_at
  `).run(
    customerId,
    t.lastEmailAt,
    t.lastEmailSubject,
    t.lastMeetingAt,
    t.lastMeetingTitle,
    t.nextMeetingAt,
    t.nextMeetingTitle,
  );
}

export interface EnrichTarget {
  id: string;
  email: string;
  name: string | null;
  revenue: number;
}

/** Top paying customers with an email address, by succeeded revenue. */
export function enrichmentTargets(limit: number): EnrichTarget[] {
  return db
    .prepare(`
      SELECT c.id, c.email, c.name,
             COALESCE(SUM(CASE WHEN ch.status = 'succeeded' THEN ch.amount END), 0) AS revenue
      FROM customers c
      LEFT JOIN charges ch ON ch.customer_id = c.id
      WHERE c.email IS NOT NULL AND c.email != ''
      GROUP BY c.id
      HAVING revenue > 0
      ORDER BY revenue DESC
      LIMIT ?
    `)
    .all(limit) as EnrichTarget[];
}

export interface Customer360Row {
  id: string;
  email: string;
  name: string | null;
  revenue: number;
  currency: string | null;
  last_charge_at: number | null;
  last_email_at: number | null;
  last_email_subject: string | null;
  last_meeting_at: number | null;
  last_meeting_title: string | null;
  next_meeting_at: number | null;
  next_meeting_title: string | null;
  last_touch_at: number | null;
}

/** The joined customer-360 view for every enriched customer. */
export function customer360(): Customer360Row[] {
  return db
    .prepare(`
      SELECT c.id, c.email, c.name,
             COALESCE(SUM(CASE WHEN ch.status = 'succeeded' THEN ch.amount END), 0) AS revenue,
             MAX(ch.currency) AS currency,
             MAX(CASE WHEN ch.status = 'succeeded' THEN ch.created_at END) AS last_charge_at,
             t.last_email_at, t.last_email_subject,
             t.last_meeting_at, t.last_meeting_title,
             t.next_meeting_at, t.next_meeting_title,
             MAX(COALESCE(t.last_email_at, 0), COALESCE(t.last_meeting_at, 0)) AS last_touch_at
      FROM customers c
      JOIN touchpoints t ON t.customer_id = c.id
      LEFT JOIN charges ch ON ch.customer_id = c.id
      GROUP BY c.id
      ORDER BY revenue DESC
    `)
    .all() as Customer360Row[];
}

export function counts(): { customers: number; charges: number; touchpoints: number } {
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  return {
    customers: one("SELECT COUNT(*) AS n FROM customers"),
    charges: one("SELECT COUNT(*) AS n FROM charges"),
    touchpoints: one("SELECT COUNT(*) AS n FROM touchpoints"),
  };
}
