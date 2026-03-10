/**
 * 🏗️ SYSTEM DESIGN: Graceful Shutdown
 *
 * On deploy, the old process gets SIGTERM. Without graceful shutdown,
 * in-flight requests get dropped (502s). This pattern:
 * 1. Stops accepting new connections
 * 2. Waits for in-flight requests to finish
 * 3. Closes DB pool
 * 4. Exits cleanly
 *
 * On AWS ECS you get 30s between SIGTERM and SIGKILL.
 */

import "dotenv/config";
import { createApp } from "@/app.js";
import { closeDb } from "./db/index.js";

const port = parseInt(process.env.PORT || "8080");

async function main() {
  const app = await createApp();

  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`Server running on :${port}`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);

    server.close(async () => {
      await closeDb();
      console.log("Shutdown complete.");
      process.exit(0);
    });

    // Force exit after 10s if connections hang
    setTimeout(() => {
      console.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});