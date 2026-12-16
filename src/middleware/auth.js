import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { redis } from "../config/redis.js";
import connectRedis from "../config/redis.js";
import pool from "../config/db.js";
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET missing");
}
const TOKEN_DAYS = 7;
export const cookieOptions = {
  httpOnly: true,
  // it protect the website CSRF(cross-site request forgery) protect from the attacks
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: TOKEN_DAYS * 24 * 60 * 60 * 1000,
};
// making the token

export function setAuthCookie(res, user_id, token_version) {
  const token = jwt.sign({ user_id, token_version }, process.env.JWT_SECRET, {
    expiresIn: `${TOKEN_DAYS}d`,
    jwtid: crypto.randomUUID(),
    algorithm: "HS256",
  });
  res.cookie("token", token, cookieOptions);
}
// used to verify the token
export async function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ error: "Login required" });
  }
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    return res.status(401).json({
      error: "Invalid or expired token",
    });
  }
  if (
    !payload.jti ||
    !payload.user_id ||
    !Number.isInteger(payload.token_version)
  ) {
    return res.status(401).json({ error: "Invalid token" });
  }
  try {
    const revoke = await redis.exists(`b1:${payload.jti}`);
    if (revoke) return res.status(401).json({ error: "Logged out" });
    const result = await pool.query(
      `SELECT token_version FROM users WHERE id = $1`,
      [payload.user_id],
    );
    if (result.rowCount === 0) {
      return res.status(401).json({ error: "User not found" });
    }
    const currentVersion = result.rows[0].token_version;

    if (payload.token_version !== currentVersion) {
      return res.status(401).json({
        error: "Session expired. Please login again.",
      });
    }
    req.user_id = payload.user_id;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
