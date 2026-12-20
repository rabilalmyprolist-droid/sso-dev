import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";

const connectDb = () => {
  const rawDbUrl = process.env.DATABASE_URL || "./database/app.db";
  const dbPath = rawDbUrl.startsWith("file:") ? rawDbUrl.slice(5) : rawDbUrl;
  const sqlite = new Database(dbPath);
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  return db;
};

export default connectDb();
