const { Pool } = require('pg');

const ALLOWED_TABLES = new Set([
  'sessions',
  'categories',
  'goals',
  'todos',
  'habits',
  'habit_events',
  'schedule_items',
  'notes',
]);

let pool = null;
let schemaPromise = null;

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set.');
    }
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
  }
  return pool;
}

async function ensureSchema() {
  if (!schemaPromise) {
    const db = getPool();
    schemaPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      for (const table of ALLOWED_TABLES) {
        await db.query(`
          CREATE TABLE IF NOT EXISTS ${table} (
            id TEXT PRIMARY KEY,
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
      }
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    return Promise.resolve(req.body ? JSON.parse(req.body) : {});
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getQueryParams(req) {
  if (req.query) return req.query;
  const url = new URL(req.url, 'http://localhost');
  return Object.fromEntries(url.searchParams.entries());
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  try {
    await ensureSchema();
    const db = getPool();
    const query = getQueryParams(req);

    if (req.method === 'GET') {
      if (query.type === 'health') {
        await db.query('SELECT 1');
        return sendJson(res, 200, { ok: true });
      }

      if (query.type === 'kv') {
        const key = String(query.key || '');
        if (!key) return sendJson(res, 400, { error: 'Missing key' });
        const { rows } = await db.query('SELECT value FROM kv_store WHERE key = $1', [key]);
        return sendJson(res, 200, { value: rows[0] ? rows[0].value : null });
      }

      if (query.type === 'collection') {
        const table = String(query.table || '');
        if (!ALLOWED_TABLES.has(table)) {
          return sendJson(res, 400, { error: 'Invalid table' });
        }
        const { rows } = await db.query(`SELECT data FROM ${table}`);
        return sendJson(res, 200, { items: rows.map((r) => r.data) });
      }

      return sendJson(res, 400, { error: 'Invalid GET type' });
    }

    if (req.method === 'PUT') {
      const body = await readJsonBody(req);

      if (body.type === 'kv') {
        const key = String(body.key || '');
        if (!key) return sendJson(res, 400, { error: 'Missing key' });
        await db.query(
          `INSERT INTO kv_store (key, value, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, JSON.stringify(body.value ?? null)]
        );
        return sendJson(res, 200, { ok: true });
      }

      if (body.type === 'collection') {
        const table = String(body.table || '');
        const item = body.item;
        if (!ALLOWED_TABLES.has(table)) {
          return sendJson(res, 400, { error: 'Invalid table' });
        }
        if (!item || item.id === undefined || item.id === null) {
          return sendJson(res, 400, { error: 'Missing item.id' });
        }
        const id = String(item.id);
        await db.query(
          `INSERT INTO ${table} (id, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [id, JSON.stringify(item)]
        );
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid PUT type' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);

      if (body.type === 'migrate') {
        const payload = body.data || {};
        const client = await db.connect();
        let inserted = 0;

        try {
          await client.query('BEGIN');

          const kvEntries = Array.isArray(payload.kv) ? payload.kv : [];
          for (const entry of kvEntries) {
            if (!entry || !entry.key) continue;
            const resKv = await client.query(
              `INSERT INTO kv_store (key, value, updated_at)
               VALUES ($1, $2::jsonb, NOW())
               ON CONFLICT (key) DO NOTHING`,
              [String(entry.key), JSON.stringify(entry.value ?? null)]
            );
            inserted += resKv.rowCount || 0;
          }

          for (const table of ALLOWED_TABLES) {
            const rows = Array.isArray(payload[table]) ? payload[table] : [];
            for (const item of rows) {
              if (!item || item.id === undefined || item.id === null) continue;
              const resRow = await client.query(
                `INSERT INTO ${table} (id, data, updated_at)
                 VALUES ($1, $2::jsonb, NOW())
                 ON CONFLICT (id) DO NOTHING`,
                [String(item.id), JSON.stringify(item)]
              );
              inserted += resRow.rowCount || 0;
            }
          }

          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }

        return sendJson(res, 200, { ok: true, inserted });
      }

      return sendJson(res, 400, { error: 'Invalid POST type' });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);

      if (body.type === 'session') {
        const id = String(body.id || '');
        const updates = body.updates || {};
        if (!id) return sendJson(res, 400, { error: 'Missing session id' });

        const { rows } = await db.query('SELECT data FROM sessions WHERE id = $1', [id]);
        if (!rows[0]) {
          return sendJson(res, 404, { error: 'Session not found' });
        }
        const existing = rows[0].data;
        const next = {
          ...existing,
          name: updates.name,
          description: updates.description,
          startTime: typeof updates.startTime === 'number' ? updates.startTime : existing.startTime,
          endTime: typeof updates.endTime === 'number' ? updates.endTime : existing.endTime,
        };
        await db.query(
          'UPDATE sessions SET data = $2::jsonb, updated_at = NOW() WHERE id = $1',
          [id, JSON.stringify(next)]
        );
        return sendJson(res, 200, { ok: true });
      }

      if (body.type === 'toggleGoalCurrent') {
        const id = String(body.id || '');
        if (!id) return sendJson(res, 400, { error: 'Missing goal id' });

        const { rows } = await db.query('SELECT data FROM goals WHERE id = $1', [id]);
        if (!rows[0]) return sendJson(res, 200, { ok: true });

        const existing = rows[0].data;
        const next = { ...existing, isCurrent: !existing.isCurrent };
        await db.query(
          'UPDATE goals SET data = $2::jsonb, updated_at = NOW() WHERE id = $1',
          [id, JSON.stringify(next)]
        );
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid PATCH type' });
    }

    if (req.method === 'DELETE') {
      if (query.type === 'kv') {
        const key = String(query.key || '');
        if (!key) return sendJson(res, 400, { error: 'Missing key' });
        await db.query('DELETE FROM kv_store WHERE key = $1', [key]);
        return sendJson(res, 200, { ok: true });
      }

      if (query.type === 'collection') {
        const table = String(query.table || '');
        const id = String(query.id || '');
        if (!ALLOWED_TABLES.has(table)) {
          return sendJson(res, 400, { error: 'Invalid table' });
        }
        if (!id) return sendJson(res, 400, { error: 'Missing id' });

        if (table === 'habits') {
          const client = await db.connect();
          try {
            await client.query('BEGIN');
            await client.query('DELETE FROM habits WHERE id = $1', [id]);
            await client.query("DELETE FROM habit_events WHERE data->>'habitId' = $1", [id]);
            await client.query('COMMIT');
          } catch (err) {
            await client.query('ROLLBACK');
            throw err;
          } finally {
            client.release();
          }
          return sendJson(res, 200, { ok: true });
        }

        await db.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid DELETE type' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('API /api/db error:', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
};
