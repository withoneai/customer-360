import * as gmail from "@withone/sdk/gmail";
import * as gcal from "@withone/sdk/googleCalendar";
import { one, connections } from "./config.js";

export interface EmailTouch {
  at: number; // unix seconds
  subject: string | null;
}

/** The most recent Gmail message to or from this address. */
export async function lastEmailTouch(email: string): Promise<EmailTouch | null> {
  const list = await one.connection(connections.gmail()).run(
    gmail.listUsersMessages({
      path: { userId: "me" },
      query: { q: `from:${email} OR to:${email}`, maxResults: 1 },
    }),
  );
  const id = (list.data as any)?.messages?.[0]?.id;
  if (!id) return null;

  const msg = await one.connection(connections.gmail()).run(
    gmail.getUsersMessage({
      path: { userId: "me", id },
      query: { format: "metadata", metadataHeaders: ["Subject"] },
    }),
  );
  const body = msg.data as any;
  const subject =
    body?.payload?.headers?.find((h: any) => h.name?.toLowerCase() === "subject")?.value ?? null;
  const internalDate = Number(body?.internalDate);
  if (!Number.isFinite(internalDate)) return null;
  return { at: Math.floor(internalDate / 1000), subject };
}

export interface MeetingTouch {
  lastAt: number | null;
  lastTitle: string | null;
  nextAt: number | null;
  nextTitle: string | null;
}

function eventTime(event: any): number | null {
  const raw = event?.start?.dateTime ?? event?.start?.date;
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/** Last and next calendar events where this address appears (attendee, title, or body). */
export async function meetingTouch(email: string): Promise<MeetingTouch> {
  const now = new Date();
  const past = new Date(now.getTime() - 365 * 86400 * 1000);
  const future = new Date(now.getTime() + 180 * 86400 * 1000);

  const search = (timeMin: Date, timeMax: Date) =>
    one.connection(connections.calendar()).run(
      gcal.listCalendarsEvents({
        path: { calendarId: "primary" },
        query: {
          q: email,
          singleEvents: true,
          orderBy: "startTime",
          timeMin: timeMin.toISOString(),
          timeMax: timeMax.toISOString(),
          maxResults: 250,
        },
      }),
    );

  const [pastRes, futureRes] = await Promise.all([search(past, now), search(now, future)]);
  const pastEvents: any[] = (pastRes.data as any)?.items ?? [];
  const futureEvents: any[] = (futureRes.data as any)?.items ?? [];

  const last = pastEvents[pastEvents.length - 1] ?? null;
  const next = futureEvents[0] ?? null;
  return {
    lastAt: last ? eventTime(last) : null,
    lastTitle: last?.summary ?? null,
    nextAt: next ? eventTime(next) : null,
    nextTitle: next?.summary ?? null,
  };
}
