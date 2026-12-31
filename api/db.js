const {
  getPool,
  getAuthenticatedUser,
  readJsonBody,
  getQueryParams,
  sendJson,
} = require('./_auth');

const ALLOWED_TABLES = new Set([
  'sessions',
  'categories',
  'goals',
  'projects',
  'todos',
  'habits',
  'habit_events',
  'schedule_items',
  'notes',
]);

let schemaPromise = null;

async function ensureSchema() {
  if (!schemaPromise) {
    const db = getPool();
    schemaPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS kv_store (
          user_id TEXT NOT NULL DEFAULT '',
          key TEXT NOT NULL,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await db.query(`ALTER TABLE kv_store ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT ''`);
      await db.query(`ALTER TABLE kv_store DROP CONSTRAINT IF EXISTS kv_store_pkey`);
      await db.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS kv_store_user_key_idx ON kv_store (user_id, key)`
      );

      for (const table of ALLOWED_TABLES) {
        await db.query(`
          CREATE TABLE IF NOT EXISTS ${table} (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL DEFAULT '',
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await db.query(
          `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT ''`
        );
        await db.query(
          `CREATE INDEX IF NOT EXISTS ${table}_user_id_idx ON ${table} (user_id)`
        );
      }
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

module.exports = async function handler(req, res) {
  try {
    await ensureSchema();
    const db = getPool();
    const query = getQueryParams(req);

    if (req.method === 'GET' && query.type === 'health') {
      await db.query('SELECT 1');
      return sendJson(res, 200, { ok: true });
    }

    const user = await getAuthenticatedUser(req);
    if (!user) {
      return sendJson(res, 401, { error: 'Authentication required' });
    }
    const userId = user.id;

    if (req.method === 'GET') {
      if (query.type === 'bootstrap') {
        const tables = Array.from(ALLOWED_TABLES);
        const [kvRes, ...tableResults] = await Promise.all([
          db.query('SELECT key, value FROM kv_store WHERE user_id = $1', [userId]),
          ...tables.map((table) =>
            db.query(`SELECT data FROM ${table} WHERE user_id = $1`, [userId])
          ),
        ]);

        const kv = {};
        for (const row of kvRes.rows) {
          kv[row.key] = row.value;
        }

        const collections = {};
        tables.forEach((table, idx) => {
          collections[table] = tableResults[idx].rows.map((r) => r.data);
        });

        return sendJson(res, 200, { kv, collections });
      }

      if (query.type === 'kv') {
        const key = String(query.key || '');
        if (!key) return sendJson(res, 400, { error: 'Missing key' });
        const { rows } = await db.query(
          'SELECT value FROM kv_store WHERE user_id = $1 AND key = $2',
          [userId, key]
        );
        return sendJson(res, 200, { value: rows[0] ? rows[0].value : null });
      }

      if (query.type === 'collection') {
        const table = String(query.table || '');
        if (!ALLOWED_TABLES.has(table)) {
          return sendJson(res, 400, { error: 'Invalid table' });
        }
        const { rows } = await db.query(`SELECT data FROM ${table} WHERE user_id = $1`, [userId]);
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
          `INSERT INTO kv_store (user_id, key, value, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [userId, key, JSON.stringify(body.value ?? null)]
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
        const result = await db.query(
          `INSERT INTO ${table} (id, user_id, data, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
           WHERE ${table}.user_id = EXCLUDED.user_id`,
          [id, userId, JSON.stringify(item)]
        );
        if (result.rowCount === 0) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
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
              `INSERT INTO kv_store (user_id, key, value, updated_at)
               VALUES ($1, $2, $3::jsonb, NOW())
               ON CONFLICT (user_id, key) DO NOTHING`,
              [userId, String(entry.key), JSON.stringify(entry.value ?? null)]
            );
            inserted += resKv.rowCount || 0;
          }

          for (const table of ALLOWED_TABLES) {
            const rows = Array.isArray(payload[table]) ? payload[table] : [];
            for (const item of rows) {
              if (!item || item.id === undefined || item.id === null) continue;
              const resRow = await client.query(
                `INSERT INTO ${table} (id, user_id, data, updated_at)
                 VALUES ($1, $2, $3::jsonb, NOW())
                 ON CONFLICT (id) DO NOTHING`,
                [String(item.id), userId, JSON.stringify(item)]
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

        const { rows } = await db.query(
          'SELECT data FROM sessions WHERE id = $1 AND user_id = $2',
          [id, userId]
        );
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
          'UPDATE sessions SET data = $3::jsonb, updated_at = NOW() WHERE id = $1 AND user_id = $2',
          [id, userId, JSON.stringify(next)]
        );
        return sendJson(res, 200, { ok: true });
      }

      if (body.type === 'toggleGoalCurrent') {
        const id = String(body.id || '');
        if (!id) return sendJson(res, 400, { error: 'Missing goal id' });

        const { rows } = await db.query(
          'SELECT data FROM goals WHERE id = $1 AND user_id = $2',
          [id, userId]
        );
        if (!rows[0]) return sendJson(res, 200, { ok: true });

        const existing = rows[0].data;
        const next = { ...existing, isCurrent: !existing.isCurrent };
        await db.query(
          'UPDATE goals SET data = $3::jsonb, updated_at = NOW() WHERE id = $1 AND user_id = $2',
          [id, userId, JSON.stringify(next)]
        );
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid PATCH type' });
    }

    if (req.method === 'DELETE') {
      if (query.type === 'kv') {
        const key = String(query.key || '');
        if (!key) return sendJson(res, 400, { error: 'Missing key' });
        await db.query('DELETE FROM kv_store WHERE user_id = $1 AND key = $2', [userId, key]);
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
            await client.query('DELETE FROM habits WHERE id = $1 AND user_id = $2', [id, userId]);
            await client.query(
              "DELETE FROM habit_events WHERE user_id = $2 AND data->>'habitId' = $1",
              [id, userId]
            );
            await client.query('COMMIT');
          } catch (err) {
            await client.query('ROLLBACK');
            throw err;
          } finally {
            client.release();
          }
          return sendJson(res, 200, { ok: true });
        }

        await db.query(`DELETE FROM ${table} WHERE id = $1 AND user_id = $2`, [id, userId]);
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
