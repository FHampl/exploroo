/** The fake tracker as a program: `node … stdio.ts <log file>`. */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createTracker } from "./tracker.js";

const [, , log = ""] = process.argv;
await createTracker(log).connect(new StdioServerTransport());
