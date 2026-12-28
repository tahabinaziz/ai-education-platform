import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import sql from "./db.js";
import apiRoutes from "./routes/api.js";
import authRoutes from "./routes/auth.js";

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true, // allow the frontend to send the login cookie
  }),
);
app.use(express.json());
app.use(cookieParser());

app.get("/api/health", async (req, res) => {
  try {
    await sql`SELECT 1`;
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    const { message, code } = err as NodeJS.ErrnoException;
    console.error("Database health check failed:", message || code);
    res.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.get("/api/test", async (req, res) => {
  try {
   return res.json({ message: "Test endpoint is working!" });
  } catch (err) {
    console.error("Test endpoint failed:", err);
    res.status(500).json({ status: "error", message: "Test endpoint failed" });
  }
});

// Keep these below the routes above: Express runs them in order.
app.use(authRoutes);
app.use("/api", apiRoutes);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

const handleError: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status >= 500 ? "Internal server error" : err.message,
  });
};
app.use(handleError);

export default app;
