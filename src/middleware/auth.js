import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { redis } from "../config/redis.js";
import connectRedis from "../config/redis.js";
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

export function setAuthCookie(res, user_id) {
  const token = jwt.sign({ user_id }, process.env.JWT_SECRET, {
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

  try {
    // it is used to verify the token
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    if (!payload.jti || !payload.user_id) {
      return res.status(401).json({ error: "Invalid token" });
    }
    const revoke = await redis.exists(`b1:${payload.jti}`);
    if (revoke) return res.status(401).json({ error: "loged out" });
    req.user_id = payload.user_id;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
