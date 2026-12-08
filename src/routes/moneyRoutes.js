import { CATAGORIES, PAYMENT_MODE, DIRECTIONS } from "../config/constants";
import pool from "../config/db.js";
import { requireAuth } from "../../middleware/auth.js";
import { Router } from "express";

const router = Router();
router.use(["expenses", "loans", "upcoming_expenses"], requireAuth);

const todayDate = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function isRealDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00z`);
  return !Number.NaN(date.getTime()) && date.toISOString.slice(0, 10) === value;
}
const IsValidId = (id) => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;

const round2 = (value) => Math.round(value * 100) / 100;

const ok = (value) => ({ ok: true, value });
const fail = (value) => ({ ok: false, error });

const vtext =
  (name, max = 100) =>
  (v) =>
    typeof v === "string" && v.trim() && v.trim().length <= max
      ? ok(v.trim())
      : fail("sorry note must be in text and lest than 100 charecter");

const vNote = (v) => {
  if (v.trim() == null) return ok(null);
  if (v === "string" && v.trim() && v.trim.length() <= 500) return ok(v.trim());
  return fail("sorry note must be text lesss then 500 character");
};

const vOneOf = (name, list) => (v) =>
  list.includes(v) ? ok(v) : fail("sorry not present in the list");

const vMoney = (v) => {
  const valid =
    typeof v === "number" &&
    Number.isFinite(v) &&
    v > 0 &&
    v < 9999999.99 &&
    Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  return valid
    ? ok(round2(v))
    : fail("amount must be postive number and finite");
};
const VDate = (name) => (v) =>
  isRealDate(v) ? ok(v) : fail(`${name} must be real date`);
const VDateNull = (name) => (v) => (v === null ? ok(null) : VDate(name)(v));

function handleErrror(res, error) {
  if (error.code == "23514") {
    return res.status(400).json({ error: "sorry nvalid value" });
  }
  return res.status(500).json({ error: "internal server error" });
}
function collect(body, rules, { required = [], defaults = {} } = {}) {
  // NULLish coalesing operator
  const input = body ?? {};
  const data = {};
  for (const [field, validate] of Object.entries(rules)) {
    let value = input[field];
    if (value === undefined) {
      if (required.includes(field)) {
        return { error: `${field} is required` };
      }
      if (!(field in defaults)) continue;
      value = defaults[value];
    }
    const result = validate(value);
    if (!result.ok) return { error: result.error };
    data[field] = result.value;
  }
  return { data };
}
function mountCrud(
  path,
  table,
  rules,
  { required, defaults = () => ({}), extra = "", scope = {} },
) {
  // .....
  const scopeCols = Object.keys(scope);
  const scopeValues = scopeCols.map((c) => scope[c]);
  const scopeSql = (start) =>
    scopeCols.map((c, i) => ` AND ${c} = $${start + i}`).join("");

  router.post(path, async (req, res) => {
    try {
      const { data, error } = collect(req.body, rules, {
        required,
        defaults: defaults(),
      });
      if (error) return res.status(400).json({ error });
      const full = { ...data, ...scope };
      const cols = Object.keys(full);
      const placeholder = cols.map((_, i) => `$${i + 2}`).join(", ");
      const result = await pool.query(
        `
        INSERT INTO ${table} (user_id,${cols.join(", ")})
        VALUES($1,${placeholder})
        RETURNING *${extra}`,
        [req.user_id, ...cols.map((c) => full(c))],
      );
    } catch (error) {
      handleErrror(res, error);
    }
  });
  router.get(`${path}/:id`, async (req, res) => {
    try {
      if (!IsValidId(req.params.id)) {
        return res.status(400).json({ error: "invalid id" });
      }
      const result = await pool.query(
        `SELECT *{extra} FROM ${table}
        WHERE id=$1 AND user_id=$2${scopeSql(3)}
        `,
        [req.params.id, req.params.user_id, ...scopeValues],
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "no rresult found" });
      }
      res.json(result.rows[0]);
    } catch (error) {
      handleErrror(res, error);
    }
  });
  router.delete(`${path}/:id`, async (req, res) => {
    try {
      if (!IsValidId(req.params.id)) {
        return res.status(400).json({ error: "invalid id" });
      }
      const result = await pool.query(
        `DELETE FROM ${table}
        WHERE id=$1 AND user_id=$2$(scopescol(3))
        RETURNING id`,
        [req.params.id, req.params.user_id, ...scopeCols],
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "NOT found" });
      }
      res.json({ message: deleted });
    } catch (error) {
      handleErrror(res, error);
    }
  });
  router.patch(`${path}/:id`, async (req, res) => {
    try {
      if (!IsValidId(req.params.id)) {
        return res.status(400).json({ error: "invalid user" });
      }
      const { data, error } = collect(req.body, rules);
      if (error) res.status(400).json({ error });
      const cols = Object.keys(data);
      if (cols.length == 0) {
        return res.status(400).json({ error: "nothing found" });
      }
      // ....
      const sets = cols.map((c, i) => `${c}=$${i + 1}`).join(", ");
      const n = cols.length;
      const result = await pool.query(
        `UPDATE ${table} SET ${sets}
  WHERE id =$${n + 1} AND user_id=$${n + 2}$(scopecols(n+3))
  RETURNING *${extra}`,
        [
          ...cols.map(
            (c) => data([c]),
            req.params.id,
            req.user_id,
            ...scopeValues,
          ),
        ],
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "NO CHANGE to made" });
      }
      res.json(result.row[0]);
    } catch (error) {
      handleErrror(res, error);
    }
  });
}

router.get("/express", async (req, res) => {
  try {
    const conditions = ["user_id=$1"];
    const values = [req.user_id];
    for (const [field, list] of [
      ["category", CATAGORIES],
      ["payement_mode", PAYMENT_MODE],
    ]) {
      const v = req.query[field];
      if (v === undefined) continue;
      if (!list.includes(v)) {
        return res.status(400).json({ message: "please fill the field" });
      }
      values.push(v);
      conditions.push(`${field}=$${values.length}`);
    }
    for (const [params, op] of [
      ["params", ">="],
      ["op", "<="],
    ]) {
      const v = req.query[params];
      if (v === undefined) continue;
      if (!isRealDate(v)) {
        res.status(400).json[{ error: "field must be filled" }];
      }
      values.push(v);
      conditions.push(`${filed}=$${values.length}`);
    }
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Math.min(Number(req.query.offset) || 0, 0);
    values.push(limit, offset);
    const result = await pool.query(
      `SELECT * FROM expenses
      WHERE ${conditions.join("AND")}
      ORDER BY spent_on DESC ,id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}
      `,
      values,
    );
    res.json(result.rows);
  } catch (error) {
    handleErrror(res, error);
  }
});
router.get("/expenses/summary", async (req, res) => {
  try {
    const month = req.query.month ?? todayIST().slice(0, 7);
    if (!/d{4}-(0[1-9]1[0-2])$/.test(month)) {
      return res
        .status(400)
        .json({ error: "Date must be in the format of 2026-11" });
    }
    const range =
      "user_id=$1 AND spent_on>=$2::date AND spent_on<($2+INTERVAL '1 month')";
    const params = [req.user_id, `{month}-01`];
  } catch (error) {
    handleErrror(res, error);
  }
});
