import bcrypt from "bcrypt";
import crypto from "node:crypto";
import pool from "../config/db.js";
import connectRedis from "../config/redis.js";
import { redis } from "../config/redis.js";
import jwt from "jsonwebtoken";
import { Router } from "express";
import {
  sendOtpEmail,
  sendVerificationEmail,
  sendResetEmail,
} from "../services/mailer.js";
import { setAuthCookie, requireAuth } from "../middleware/auth.js";
const VERIFY_TTL = 86400;
const router = Router();
const saltRounds = 10;
const OTP_TTL = Number(process.env.OTP_TTL_SECONDS) || 300; // seconds
const MAX_ATTEMPTS = 5;
const loginOtpkey = (email) => `otp:${email}`;
const resetOtpkey = (email) => "otp:{email}";
const loginattemptsKey = (email) => `otp_attempts:${email}`;
const resetattemptsKey = (email) => `otp_attempts:${email}`;

const verifyKey = (token) => `email:${token}`;
const generateOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

async function sendVerification(user_id, email) {
  const token = crypto.randomBytes(32).toString("hex");

  await redis.set(verifyKey(token), String(user_id), { EX: VERIFY_TTL });

  const base = process.env.APP_URL || "http://localhost:3000";

  const link = `${base}/auth/verify-email?token=${token}`;

  await sendVerificationEmail(email, link);
}

router.post("/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (
      typeof username !== "string" ||
      !username.trim() ||
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        error: "Username,email,password(minimum 8 character) are required",
      });
    }
    const normalEmail = email.trim().toLowerCase();
    const existing = await pool.query("SELECT id FROM users WHERE email=$1", [
      normalEmail,
    ]);
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: "Email is registered" });
    }
    const hash = await bcrypt.hash(password, saltRounds);

    const result = await pool.query(
      `INSERT INTO users (username, email, password_hash )
       VALUES ($1, $2, $3)
       RETURNING id, username, email`,
      [username.trim(), email.trim().toLowerCase(), hash],
    );
    const user = result.rows[0];
    try {
      console.log("successful");
      await sendVerification(user.id, user.email);
    } catch (mailError) {
      console.error("regstration email failed:", mailError);
    }
    res.status(201).json({
      message: "please check your email.",
      user,
    });
  } catch (error) {
    // unique validation code
    if (error.code === "23505") {
      return res.status(409).json({ error: "Email already registered" });
    }
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ error: "Email is required" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const generic = {
      message: "if email is valid.otp is sent",
    };
    const allowed = await redis.set(`reset_cooldown:${cleanEmail}`, "1", {
      NX: true,
      EX: 60,
    });

    if (!allowed) {
      return res.status(429).json({ error: "wait till 60 seconds." });
    }
    const result = await pool.query("SELECT id from users WHERE email= $1", [
      cleanEmail,
    ]);
    if (result.rowCount == 0) return res.json(generic);
    const otp = generateOtp();
    const hashOpt = await bcrypt.hash(otp, saltRounds);
    await redis.set(resetOtpkey(cleanEmail), hashOpt, { EX: OTP_TTL });
    await sendResetEmail(cleanEmail, otp);
    return res.json({
      message: "If email is valid, OTP is sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      error: "something wrong",
    });
  }
});

router.post("/reset-password/verify", async (req, res) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body;
    if (
      typeof email !== "string" ||
      typeof otp !== "string" ||
      typeof newPassword !== "string" ||
      typeof confirmPassword !== "string"
    ) {
      return res.status(400).json({
        error: "Email, OTP and passwords are required",
      });
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      return res.status(400).json({
        error: "OTP must be 6 digits",
      });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({
        error: "Password must contain at least 8 characters",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        error: "Passwords do not match",
      });
    }
    const cleanEmail = email.trim().toLowerCase();

    const savedOtp = await redis.get(resetOtpkey(cleanEmail));
    if (!savedOtp) {
      return res.status(400).json({
        error: "OTP expired or not found. Request a new OTP.",
      });
    }
    const attempts = await redis.incr(resetattemptsKey(cleanEmail));
    if (attempts === 1) {
      await redis.expire(resetAttemptsKey(cleanEmail), OTP_TTL);
    }

    if (attempts > MAX_ATTEMPTS) {
      await redis.del(resetOtpkey(cleanEmail));
      await redis.del(resetattemptsKey(cleanEmail));
      return res.status(429).json({
        error: "Too many wrong attempts. Request a new OTP.",
      });
    }
    const isMatch = await bcrypt.compare(otp.trim(), savedOtp);

    if (!isMatch) {
      return res.status(401).json({
        error: "Wrong OTP",
      });
    }
    const userResult = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [cleanEmail],
    );

    if (userResult.rowCount === 0) {
      return res.status(404).json({
        error: "User not found",
      });
    }
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
      hashedPassword,
      userResult.rows[0].id,
    ]);

    await redis.del(resetOtpkey(cleanEmail));
    await redis.del(resetattemptsKey(cleanEmail));

    return res.json({
      message: "Password reset successfully. Please login again.",
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const cleanEmail = email.trim().toLowerCase();

    const result = await pool.query(
      "SELECT id, username, email, password_hash,email_verified FROM users WHERE email = $1",
      [cleanEmail],
    );
    const user = result.rows[0];
    const isMatch =
      user && (await bcrypt.compare(password, user.password_hash));
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    if (!user.email_verified) {
      return res.status(403).json({ error: "please verify your email first." });
    }
    const otp = generateOtp();
    const hashedOtp = await bcrypt.hash(otp, saltRounds);
    await redis.set(loginOtpkey(cleanEmail), hashedOtp, { EX: OTP_TTL });
    await redis.del(loginattemptsKey(cleanEmail));

    try {
      await sendOtpEmail(cleanEmail, otp);
    } catch (mailError) {
      console.error("Email send failed:", mailError);
      await redis.del(otpKey(cleanEmail));
      return res
        .status(500)
        .json({ error: "Could not send OTP email. Try again." });
    }

    res.json({ message: "OTP sent to your email", email: cleanEmail });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/verify-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (typeof email !== "string" || typeof otp !== "string") {
      return res.status(400).json({ error: "Email and OTP are required" });
    }

    const cleanEmail = email.trim().toLowerCase();
    const expectedOtp = otp.trim();
    const savedOtp = await redis.get(otpKey(cleanEmail));
    if (!savedOtp) {
      return res
        .status(400)
        .json({ error: "OTP expired or not found. Login again." });
    }

    const attempts = await redis.incr(attemptsKey(cleanEmail));
    if (attempts === 1) {
      await redis.expire(attemptsKey(cleanEmail), OTP_TTL);
    }
    if (attempts > MAX_ATTEMPTS) {
      await redis.del(otpKey(cleanEmail));
      await redis.del(attemptsKey(cleanEmail));
      return res
        .status(429)
        .json({ error: "Too many wrong attempts. Login again." });
    }
    const isMatch = await bcrypt.compare(expectedOtp.trim(), savedOtp);
    if (!isMatch) {
      return res.status(401).json({
        error: "Wrong OTP",
      });
    }
    await redis.del(otpKey(cleanEmail));
    await redis.del(attemptsKey(cleanEmail));

    const result = await pool.query(
      "SELECT id, username, email FROM users WHERE email = $1",
      [cleanEmail],
    );
    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    setAuthCookie(res, user.id);
    res.json(user);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/change-password", requireAuth, async (req, res) => {
  try {
    const { oldPassword, newPassword, confirmPassword } = req.body;

    if (
      typeof oldPassword !== "string" ||
      typeof newPassword !== "string" ||
      typeof confirmPassword !== "string"
    ) {
      return res.status(400).json({
        error: "All fields are required",
      });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({
        error: "Password must contain at least 8 characters",
      });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        error: "Passwords do not match",
      });
    }
    const result = await pool.query(
      "SELECT password_hash FROM users WHERE user_id=$1 ",
      [req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "User not found",
      });
    }
    const match = await bcrypt.compare(
      oldPassword,
      result.rows[0].password_hash,
    );
    if (!match) {
      return res.status(401).json({
        error: "Old password does not match",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
      hashedPassword,
      req.user_id,
    ]);

    return res.json({
      message: "Password changed successfully. Please login again.",
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      error: "Internal server error",
    });
  }
});

router.get("/verify-email", async (req, res) => {
  try {
    const { token } = req.query;
    if (typeof token !== "string" || !token) {
      return res.status(400).json({ error: "Invalid link " });
    }
    const user_id = await redis.getDel(verifyKey(token));
    if (!user_id) {
      return res
        .status(400)
        .json({ error: "Link expired or already used. Request a new one." });
    }
    const result = await pool.query(
      "UPDATE users SET email_verified=TRUE WHERE id=$1 RETURNING id",
      [user_id],
    );
    if (result.rowCount === 0) {
      return res.status(400).json({ error: "User not found" });
    }
    res.redirect("/");
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/resend", async (req, res) => {
  try {
    const { email } = req.body;
    if (typeof email !== "string") {
      return res.status(400).json({ error: "Email is required" });
    }
    const cleanEmail = email.trim().toLowerCase();
    const result = await pool.query(
      "SELECT id, email_verified FROM users WHERE email = $1",
      [cleanEmail],
    );
    const user = result.rows[0];
    if (user && !user.email_verified) {
      const allowed = await redis.set(`verify_cooldown:${cleanEmail}`, "1", {
        NX: true,
        EX: 60,
      });
      if (!allowed) {
        return res
          .status(429)
          .json({ error: "Wait 60 seconds and try again." });
      }
      await sendVerification(user.id, cleanEmail);
    }
    res.json({
      message: "If the email needs verification, a link has been sent.",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// understanding which user send the requet by token
router.get("/me", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT username, email FROM users WHERE id = $1",
      [req.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(401).json({ error: "User not found" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/logout", async (req, res) => {
  const token = req.cookies?.token;
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: "HS256",
      });
      const ttl = payload.exp - Math.floor(Date.now() / 1000);
      if (ttl > 0) await redis.set(`b1:${payload.jti}`, "1", { EX: ttl });
    } catch (error) {}
  }
  res.clearCookie("token");
  res.json({ message: "Logged out" });
});

export default router;
