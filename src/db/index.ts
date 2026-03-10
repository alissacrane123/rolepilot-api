import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema/index.js";

const connectionString = process.env.DATABASE_URL!;

// - creates a connection pool
// - when your code needs to run a query, it borrows a connection, 
// runs the query, and returns the connection
// - if all 20 connections are in use, the next query waits in line.
const queryClient = postgres(connectionString, {
  max: 20,
  idle_timeout: 20,
  connect_timeout: 10,
});

// instead of writing raw SQL strings, we can write type-safe queries
export const db = drizzle(queryClient, { schema });

// closes the connection pool
export async function closeDb() {
  await queryClient.end();
}