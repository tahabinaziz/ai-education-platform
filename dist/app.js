import cookieParser from "cookie-parser";
import cors from "cors";
import express, {} from "express";
import { flattenError, ZodError } from "zod";
import sql from "./db.js";
import { getUser, registerUser, resetPassword } from "./model/users.js";
import { forgetPasswordSchema, registerSchema, resetPasswordSchema, } from "./schemas/auth.js";
import authentication from "./middleware/authentication.js";
import { createResetToken, getResetTokenUser } from "./utility/resetToken.js";
const app = express();
app.use(cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true, // allow the frontend to send the login cookie
}));
app.use(express.json());
app.use(cookieParser());
app.get("/api/health", async (req, res) => {
    try {
        await sql `SELECT 1`;
        res.json({ status: "ok", database: "connected" });
    }
    catch (err) {
        const { message, code } = err;
        console.error("Database health check failed:", message || code);
        res.status(503).json({ status: "error", database: "disconnected" });
    }
});
app.get("/api/test", async (req, res) => {
    try {
        return res.json({ message: "Test endpoint is working!" });
    }
    catch (err) {
        console.error("Test endpoint failed:", err);
        res.status(500).json({ status: "error", message: "Test endpoint failed" });
    }
});
app.post("/registration", async (req, res) => {
    try {
        const { name, email, password, platform_role } = registerSchema.parse(req.body);
        const existing = await getUser(email);
        if (existing.length > 0) {
            return res.status(409).json({ error: "User already exists" });
        }
        await registerUser(name ?? "", email, password, platform_role);
        return res.status(201).json({ message: "New user has been created!" });
    }
    catch (error) {
        if (error instanceof ZodError) {
            return res.status(400).json({
                error: "Invalid input",
                fields: flattenError(error).fieldErrors,
            });
        }
        console.error("Registration failed:", error);
        return res.status(500).json({ error: "Could not create the user" });
    }
});
app.post("/login", authentication, (req, res) => {
    return res
        .cookie("access_token", req.access_token, {
        httpOnly: true,
        secure: true, // browsers require this when sameSite is "none"
        sameSite: "none",
    })
        .status(200)
        .json({
        message: "Logged in successfully 😊 👌",
        user: {
            id: req.user?.id,
            email: req.user?.email,
            name: req.user?.full_name,
        },
        access_token: req.access_token,
    });
});
app.post("/logout", (req, res) => {
    return res
        // Must match the options in /login, or the browser keeps the cookie.
        .clearCookie("access_token", {
        httpOnly: true,
        secure: true,
        sameSite: "none",
    })
        .status(200)
        .json({ message: "Successfully logged out 😏 🍀" });
});
// Step 1: the user asks for a reset link.
app.post("/forget_password", async (req, res) => {
    try {
        const { email } = forgetPasswordSchema.parse(req.body);
        const [user] = await getUser(email);
        if (user) {
            const token = createResetToken(user.id, user.password);
            const frontend = process.env.CORS_ORIGIN || "http://localhost:3000";
            const link = `${frontend}/reset-password?token=${token}`;
            // TODO: email this link to the user. Never log it in production.
            if (process.env.NODE_ENV === "production") {
                console.error("Password reset email not sent: no email service set up");
            }
            else {
                console.log(`Password reset link for ${email}: ${link}`);
            }
        }
        // Same reply either way, so nobody can check which emails are registered.
        return res.status(200).json({
            message: "If that email is registered, a reset link has been sent.",
        });
    }
    catch (error) {
        if (error instanceof ZodError) {
            return res.status(400).json({
                error: "Invalid input",
                fields: flattenError(error).fieldErrors,
            });
        }
        console.error("Forget password failed:", error);
        return res.status(500).json({ error: "Could not request a reset" });
    }
});
// Step 2: the user sends the token from the link with a new password.
app.post("/reset_password", async (req, res) => {
    try {
        const { token, newPassword } = resetPasswordSchema.parse(req.body);
        const user = await getResetTokenUser(token);
        if (!user) {
            return res
                .status(400)
                .json({ error: "This reset link is invalid or has expired" });
        }
        await resetPassword(user.email, newPassword);
        return res.status(200).json({ message: "Password reset successfully" });
    }
    catch (error) {
        if (error instanceof ZodError) {
            return res.status(400).json({
                error: "Invalid input",
                fields: flattenError(error).fieldErrors,
            });
        }
        console.error("Reset password failed:", error);
        return res.status(500).json({ error: "Could not reset the password" });
    }
});
app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});
const handleError = (err, req, res, next) => {
    if (res.headersSent)
        return next(err);
    const status = err.status || 500;
    if (status >= 500)
        console.error(err);
    res.status(status).json({
        error: status >= 500 ? "Internal server error" : err.message,
    });
};
app.use(handleError);
export default app;
