import { ENRICH_LIMIT, LOOKBACK_DAYS, MAX_PAGES } from "../config.js";
import {
  counts,
  enrichmentTargets,
  saveTouchpoints,
  upsertCharges,
  upsertCustomers,
} from "../db.js";
import { fetchChargesPage, fetchCustomersPage } from "../stripe.js";
import { lastEmailTouch, meetingTouch } from "../touchpoints.js";
import { inngest } from "./client.js";

/**
 * The orchestrator. Runs nightly (and on demand via `npm run sync`):
 * pages through Stripe customers and charges with one durable step per page,
 * then fans out one enrichment event per paying customer.
 */
export const syncWarehouse = inngest.createFunction(
  { id: "sync-warehouse", name: "Sync warehouse (Stripe -> SQLite)", concurrency: [{ limit: 1 }] },
  [{ event: "warehouse/sync.requested" }, { cron: "0 6 * * *" }],
  async ({ step }) => {
    // 1. Stripe customers, one retryable step per page.
    let cursor: string | null = null;
    let customers = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res: { count: number; cursor: string | null; hasMore: boolean } = await step.run(
        `stripe-customers-page-${page}`,
        async () => {
          const p = await fetchCustomersPage(cursor ?? undefined);
          upsertCustomers(p.rows);
          return { count: p.rows.length, cursor: p.nextCursor, hasMore: p.hasMore };
        },
      );
      customers += res.count;
      cursor = res.cursor;
      if (!res.hasMore) break;
    }

    // 2. Stripe charges over the lookback window.
    const createdGte = Math.floor(Date.now() / 1000) - LOOKBACK_DAYS * 86400;
    cursor = null;
    let charges = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res: { count: number; cursor: string | null; hasMore: boolean } = await step.run(
        `stripe-charges-page-${page}`,
        async () => {
          const p = await fetchChargesPage(createdGte, cursor ?? undefined);
          upsertCharges(p.rows);
          return { count: p.rows.length, cursor: p.nextCursor, hasMore: p.hasMore };
        },
      );
      charges += res.count;
      cursor = res.cursor;
      if (!res.hasMore) break;
    }

    // 3. Fan out: one event per top paying customer. Inngest runs the
    //    enrichment function once per event, concurrency-limited.
    const targets = await step.run("pick-enrichment-targets", () => enrichmentTargets(ENRICH_LIMIT));
    if (targets.length > 0) {
      await step.sendEvent(
        "enrich-fan-out",
        targets.map((t) => ({
          name: "warehouse/customer.enrich" as const,
          data: { customerId: t.id, email: t.email, name: t.name },
        })),
      );
    }

    return { synced: { customers, charges }, enrichQueued: targets.length, warehouse: counts() };
  },
);

/**
 * Enriches one customer: last Gmail touch plus last and next calendar
 * meeting. Runs once per fan-out event, at most 4 at a time.
 */
export const enrichCustomer = inngest.createFunction(
  {
    id: "enrich-customer",
    name: "Enrich customer (Gmail + Calendar)",
    concurrency: [{ limit: 4 }],
    retries: 2,
  },
  { event: "warehouse/customer.enrich" },
  async ({ event, step }) => {
    const { customerId, email } = event.data as { customerId: string; email: string };

    const mail = await step.run("gmail-last-touch", () => lastEmailTouch(email));
    const cal = await step.run("calendar-touch", () => meetingTouch(email));

    await step.run("save-touchpoints", async () => {
      saveTouchpoints(customerId, {
        lastEmailAt: mail?.at ?? null,
        lastEmailSubject: mail?.subject ?? null,
        lastMeetingAt: cal.lastAt,
        lastMeetingTitle: cal.lastTitle,
        nextMeetingAt: cal.nextAt,
        nextMeetingTitle: cal.nextTitle,
      });
      return { saved: true };
    });

    return {
      email,
      lastEmailAt: mail?.at ?? null,
      lastMeetingAt: cal.lastAt,
      nextMeetingAt: cal.nextAt,
    };
  },
);
