import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.js";

const connectDb = () => {
  const dbUrl = process.env.DATABASE_URL || "file:./database/app.db";
  const sqlite = new Database(dbUrl);
  const db = drizzle(sqlite, { schema });
  return db;
};

export default connectDb();
