import { writeFileSync } from "node:fs";
import { CLAUDE_MODEL, QUIET_DAYS } from "./config.js";
import { counts, customer360, type Customer360Row } from "./db.js";

const now = Math.floor(Date.now() / 1000);

function money(cents: number, currency: string | null): string {
  const code = (currency ?? "usd").toUpperCase();
  return `${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })} ${code}`;
}

function ago(unix: number | null): string {
  if (!unix) return "never";
  const days = Math.floor((now - unix) / 86400);
  if (days <= 0) return "today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

function inDays(unix: number | null): string {
  if (!unix) return "none";
  const days = Math.ceil((unix - now) / 86400);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

function label(row: Customer360Row): string {
  return row.name || row.email;
}

function quietDays(row: Customer360Row): number {
  if (!row.last_touch_at) return Infinity;
  return Math.floor((now - row.last_touch_at) / 86400);
}

function isQuiet(row: Customer360Row): boolean {
  return row.revenue > 0 && !row.next_meeting_at && quietDays(row) > QUIET_DAYS;
}

async function aiBrief(quiet: Customer360Row[]): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY || quiet.length === 0) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const anthropic = new Anthropic();

  const facts = quiet
    .slice(0, 5)
    .map(
      (r) =>
        `- ${label(r)} (${r.email}): ${money(r.revenue, r.currency)} in the last year, ` +
        `last charge ${ago(r.last_charge_at)}, last email ${ago(r.last_email_at)}` +
        (r.last_email_subject ? ` ("${r.last_email_subject}")` : "") +
        `, last meeting ${ago(r.last_meeting_at)}` +
        (r.last_meeting_title ? ` ("${r.last_meeting_title}")` : "") +
        `, no upcoming meeting`,
    )
    .join("\n");

  const res = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1000,
    messages: [
      {
        role: "user",
        content:
          `These paying customers have had no email or meeting touch in over ${QUIET_DAYS} days:\n\n` +
          `${facts}\n\n` +
          `Write a short brief for the account owner: 2-3 sentences on the overall picture, ` +
          `then one bullet per customer with a concrete suggested next step. ` +
          `Plain text, no headers, no preamble.`,
      },
    ],
  });
  const block = res.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text.trim() : null;
}

const rows = customer360();
const stats = counts();

if (rows.length === 0) {
  console.log("The warehouse is empty. Start the app (npm run dev), then run: npm run sync");
  process.exit(0);
}

const quiet = rows.filter(isQuiet).sort((a, b) => b.revenue - a.revenue);
const brief = await aiBrief(quiet);

const lines: string[] = [];
lines.push(`# Customer 360 report`);
lines.push("");
lines.push(
  `Warehouse: ${stats.customers} customers, ${stats.charges} charges, ` +
    `${stats.touchpoints} enriched. Quiet threshold: ${QUIET_DAYS} days.`,
);
lines.push("");

if (brief) {
  lines.push(`## AI brief`);
  lines.push("");
  lines.push(brief);
  lines.push("");
}

lines.push(`## Quiet paying customers (${quiet.length})`);
lines.push("");
if (quiet.length === 0) {
  lines.push(`Nobody. Every paying customer has a touch within ${QUIET_DAYS} days or a meeting on the calendar.`);
} else {
  lines.push(`| Customer | Revenue (1y) | Last charge | Last email | Last meeting |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  for (const r of quiet) {
    lines.push(
      `| ${label(r)} | ${money(r.revenue, r.currency)} | ${ago(r.last_charge_at)} | ` +
        `${ago(r.last_email_at)} | ${ago(r.last_meeting_at)} |`,
    );
  }
}
lines.push("");

lines.push(`## All enriched customers (${rows.length})`);
lines.push("");
lines.push(`| Customer | Revenue (1y) | Last email | Last meeting | Next meeting |`);
lines.push(`| --- | --- | --- | --- | --- |`);
for (const r of rows) {
  lines.push(
    `| ${label(r)} | ${money(r.revenue, r.currency)} | ${ago(r.last_email_at)} | ` +
      `${ago(r.last_meeting_at)} | ${inDays(r.next_meeting_at)} |`,
  );
}
lines.push("");

const report = lines.join("\n");
writeFileSync(new URL("../report.md", import.meta.url), report);
console.log(report);
console.log(`Written to report.md`);
