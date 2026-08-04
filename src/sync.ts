import { inngest } from "./inngest/client.js";

// `npm run sync` before `npm run dev` is the easy mistake to make, and the Inngest
// client's own failure for it is a raw undici stack ending in ECONNREFUSED ::1:8288.
// Say which process is missing instead.
try {
  await inngest.send({ name: "warehouse/sync.requested", data: {} });
} catch (err) {
  if ((err as { cause?: { code?: string } })?.cause?.code === "ECONNREFUSED") {
    console.error("Could not reach the Inngest dev server on http://localhost:8288.");
    console.error("Start it with `npm run dev` in another terminal, then run this again.");
    process.exit(1);
  }
  throw err;
}

console.log("Sync requested.");
console.log("Watch it run at http://localhost:8288 (the Inngest dev server UI).");
console.log("When it settles, run: npm run report");
