import postgres from "postgres";
for (const name of [
    "DATABASE_HOST",
    "DATABASE_NAME",
    "DATABASE_USER",
    "DATABASE_PASSWORD",
]) {
    if (!process.env[name]) {
        throw new Error(`${name} is not set. Add it to backend/.env`);
    }
}
const sql = postgres({
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT) || 5432,
    database: process.env.DATABASE_NAME,
    username: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    // Adds the query and its values to errors, so keep it out of production logs.
    debug: process.env.NODE_ENV !== "production",
    // SSL is required unless turned off, e.g. for a local database without it.
    ssl: process.env.DATABASE_SSL === "false" ? false : "require",
});
export default sql;
