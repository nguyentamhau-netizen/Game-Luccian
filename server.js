const express = require("express");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const port = process.env.PORT || 3000;
const root = __dirname;

app.use(express.json());
app.use(express.static(root));

const databaseUrl = process.env.DATABASE_URL || "";
const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
    })
  : null;

async function initDb() {
  if (!pool) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_played_at TIMESTAMPTZ
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      time_seconds NUMERIC(10,2) NOT NULL,
      reason TEXT NOT NULL,
      played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function normalizeName(name) {
  return String(name || "").replace(/\s+/g, " ").trim().slice(0, 18);
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

app.get("/api/health", async (_req, res) => {
  if (!pool) {
    res.json({ ok: true, mode: "local-fallback" });
    return;
  }

  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, mode: "postgres" });
  } catch (error) {
    res.status(500).json({ ok: false, error: "Database unavailable" });
  }
});

app.get("/api/profiles", async (_req, res) => {
  if (!pool) {
    res.json({ profiles: [] });
    return;
  }

  const result = await pool.query(`
    SELECT
      p.id,
      p.name,
      p.created_at,
      p.last_played_at,
      COALESCE(MAX(r.time_seconds), 0) AS best_time,
      COUNT(r.id) AS run_count
    FROM profiles p
    LEFT JOIN runs r ON r.profile_id = p.id
    GROUP BY p.id
    ORDER BY p.name ASC;
  `);

  res.json({
    profiles: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      lastPlayedAt: row.last_played_at,
      bestTime: Number(row.best_time || 0),
      runCount: Number(row.run_count || 0),
    })),
  });
});

app.post("/api/profiles", async (req, res) => {
  if (!pool) {
    res.status(503).json({ error: "Database not configured" });
    return;
  }

  const name = normalizeName(req.body?.name);
  if (!name) {
    res.status(400).json({ error: "Profile name is required" });
    return;
  }

  const existing = await pool.query(
    `
      SELECT
        p.id,
        p.name,
        p.created_at,
        p.last_played_at,
        COALESCE(MAX(r.time_seconds), 0) AS best_time,
        COUNT(r.id) AS run_count
      FROM profiles p
      LEFT JOIN runs r ON r.profile_id = p.id
      WHERE LOWER(p.name) = LOWER($1)
      GROUP BY p.id;
    `,
    [name]
  );

  if (existing.rows.length) {
    const row = existing.rows[0];
    res.json({
      profile: {
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        lastPlayedAt: row.last_played_at,
        bestTime: Number(row.best_time || 0),
        runCount: Number(row.run_count || 0),
      },
      created: false,
    });
    return;
  }

  const id = uid();
  const inserted = await pool.query(
    `
      INSERT INTO profiles (id, name)
      VALUES ($1, $2)
      RETURNING id, name, created_at, last_played_at;
    `,
    [id, name]
  );

  const row = inserted.rows[0];
  res.json({
    profile: {
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      lastPlayedAt: row.last_played_at,
      bestTime: 0,
      runCount: 0,
    },
    created: true,
  });
});

app.get("/api/profiles/:id/history", async (req, res) => {
  if (!pool) {
    res.json({ runs: [] });
    return;
  }

  const result = await pool.query(
    `
      SELECT id, time_seconds, reason, played_at
      FROM runs
      WHERE profile_id = $1
      ORDER BY played_at DESC
      LIMIT 8;
    `,
    [req.params.id]
  );

  res.json({
    runs: result.rows.map((row) => ({
      id: row.id,
      time: Number(row.time_seconds),
      reason: row.reason,
      playedAt: row.played_at,
    })),
  });
});

app.get("/api/leaderboard", async (_req, res) => {
  if (!pool) {
    res.json({ leaderboard: [] });
    return;
  }

  const result = await pool.query(`
    SELECT
      p.id,
      p.name,
      COALESCE(MAX(r.time_seconds), 0) AS best_time,
      COUNT(r.id) AS run_count,
      MAX(r.played_at) AS last_played_at
    FROM profiles p
    LEFT JOIN runs r ON r.profile_id = p.id
    GROUP BY p.id
    ORDER BY best_time DESC, last_played_at DESC NULLS LAST, p.name ASC
    LIMIT 10;
  `);

  res.json({
    leaderboard: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      bestTime: Number(row.best_time || 0),
      runCount: Number(row.run_count || 0),
      lastPlayedAt: row.last_played_at,
    })),
  });
});

app.post("/api/runs", async (req, res) => {
  if (!pool) {
    res.status(503).json({ error: "Database not configured" });
    return;
  }

  const profileId = String(req.body?.profileId || "").trim();
  const time = Number(req.body?.time);
  const reason = String(req.body?.reason || "").trim().slice(0, 80);

  if (!profileId || !Number.isFinite(time) || time < 0 || !reason) {
    res.status(400).json({ error: "Invalid run payload" });
    return;
  }

  const profileExists = await pool.query("SELECT id FROM profiles WHERE id = $1", [profileId]);
  if (!profileExists.rows.length) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }

  const id = uid();
  await pool.query(
    `
      INSERT INTO runs (id, profile_id, time_seconds, reason)
      VALUES ($1, $2, $3, $4);
    `,
    [id, profileId, Number(time.toFixed(2)), reason]
  );

  await pool.query(
    `
      UPDATE profiles
      SET last_played_at = NOW()
      WHERE id = $1;
    `,
    [profileId]
  );

  res.json({ ok: true, id });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(root, "index.html"));
});

initDb()
  .then(() => {
    app.listen(port, () => {
      console.log(`Lucian Dodge Trainer listening on port ${port}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize database", error);
    process.exit(1);
  });
