import "dotenv/config";
import { One } from "@withone/sdk";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

export const one = new One(required("ONE_SECRET"));

export const connections = {
  stripe: () => required("ONE_CONNECTION_STRIPE"),
  gmail: () => required("ONE_CONNECTION_GMAIL"),
  calendar: () => required("ONE_CONNECTION_CALENDAR"),
};

function intEnv(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/** How many top customers (by revenue) get Gmail/Calendar enrichment per sync. */
export const ENRICH_LIMIT = intEnv("ENRICH_LIMIT", 25);

/** Days without an email or meeting before a paying customer counts as quiet. */
export const QUIET_DAYS = intEnv("QUIET_DAYS", 21);

/** How far back to sync Stripe charges. */
export const LOOKBACK_DAYS = intEnv("LOOKBACK_DAYS", 365);

/** Safety cap on pagination (100 records per page). */
export const MAX_PAGES = intEnv("MAX_PAGES", 30);

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5";
