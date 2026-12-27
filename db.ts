import postgres from "postgres";

// Vercel sets NODE_ENV to "production". On your PC it is unset: development.
const isProduction = process.env.NODE_ENV === "production";

// Development: the local database, from the DATABASE_* values in .env.
function connectDevelopment() {
  return postgres({
    host: process.env.DATABASE_HOST || "localhost",
    port: Number(process.env.DATABASE_PORT) || 5432,
    database: process.env.DATABASE_NAME,
    username: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    ssl: process.env.DATABASE_SSL === "false" ? false : "require",
    // Adds the query and its values to errors, so never use it in production.
    debug: true,
  });
}

// Production: the hosted database, from DATABASE_URL in Vercel's settings.
function connectProduction() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    // Not thrown, so routes that don't use the database keep working.
    console.error("DATABASE_URL is not set: database queries will fail");
  }
  return postgres(url ?? "", {
    ssl: "require",
    // Hosted connection poolers may not support prepared statements.
    prepare: false,
  });
}

const sql = isProduction ? connectProduction() : connectDevelopment();

export default sql;
