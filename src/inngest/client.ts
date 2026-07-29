import { Inngest } from "inngest";

// Dev mode (no signing, events go to the local dev server) unless a real
// event key is configured for production.
export const inngest = new Inngest({
  id: "customer-360",
  isDev: !process.env.INNGEST_EVENT_KEY,
});
