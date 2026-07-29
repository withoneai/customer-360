import express from "express";
import { serve } from "inngest/express";
import { inngest } from "./inngest/client.js";
import { enrichCustomer, syncWarehouse } from "./inngest/functions.js";

const app = express();
app.use(express.json({ limit: "5mb" }));
app.use("/api/inngest", serve({ client: inngest, functions: [syncWarehouse, enrichCustomer] }));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`customer-360 listening on http://localhost:${port} (functions at /api/inngest)`);
});
