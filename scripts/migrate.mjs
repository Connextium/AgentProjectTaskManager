import { readFile } from "node:fs/promises";
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to the target PostgreSQL database first.");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await sql.unsafe(schema).simple();
  console.log("Project database schema is ready.");
} catch (error) {
  console.error(`Database setup failed (${error.code ?? error.name}). ${error.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
