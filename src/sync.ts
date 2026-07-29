import { inngest } from "./inngest/client.js";

await inngest.send({ name: "warehouse/sync.requested", data: {} });
console.log("Sync requested.");
console.log("Watch it run at http://localhost:8288 (the Inngest dev server UI).");
console.log("When it settles, run: npm run report");
