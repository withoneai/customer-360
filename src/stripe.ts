import * as stripe from "@withone/sdk/stripe";
import { one, connections } from "./config.js";
import type { ChargeRow, CustomerRow } from "./db.js";

export interface Page<T> {
  rows: T[];
  hasMore: boolean;
  nextCursor: string | null;
}

export async function fetchCustomersPage(startingAfter?: string): Promise<Page<CustomerRow>> {
  const res = await one.connection(connections.stripe()).run(
    stripe.listCustomers({
      query: {
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      },
    }),
  );
  const body = res.data as any;
  const data: any[] = body?.data ?? [];
  return {
    rows: data.map((c) => ({
      id: c.id,
      email: c.email ?? null,
      name: c.name ?? null,
      created_at: c.created ?? null,
    })),
    hasMore: Boolean(body?.has_more),
    nextCursor: data.length ? data[data.length - 1].id : null,
  };
}

export async function fetchChargesPage(
  createdGte: number,
  startingAfter?: string,
): Promise<Page<ChargeRow>> {
  const res = await one.connection(connections.stripe()).run(
    stripe.listCharges({
      // Stripe's range filter serializes as created[gte]=... in the query string.
      query: {
        limit: 100,
        "created[gte]": createdGte,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      } as never,
    }),
  );
  const body = res.data as any;
  const data: any[] = body?.data ?? [];
  return {
    rows: data.map((ch) => ({
      id: ch.id,
      customer_id: typeof ch.customer === "string" ? ch.customer : (ch.customer?.id ?? null),
      amount: ch.amount ?? 0,
      currency: ch.currency ?? "usd",
      status: ch.status ?? "unknown",
      created_at: ch.created ?? 0,
      description: ch.description ?? null,
    })),
    hasMore: Boolean(body?.has_more),
    nextCursor: data.length ? data[data.length - 1].id : null,
  };
}
