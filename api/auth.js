const crypto = require('crypto');
const {
  getPool,
  ensureAuthSchema,
  hashPassword,
  verifyPassword,
  createAuthSession,
  deleteAuthSession,
  getAuthenticatedUser,
  setSessionCookie,
  clearSessionCookie,
  readJsonBody,
  sendJson,
} = require('./_auth');

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,32}$/;

module.exports = async function handler(req, res) {
  try {
    await ensureAuthSchema();
    const db = getPool();

    if (req.method === 'GET') {
      const user = await getAuthenticatedUser(req);
      return sendJson(res, 200, { user });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || '');

      if (action === 'register') {
        const username = String(body.username || '').trim();
        const password = typeof body.password === 'string' ? body.password : '';
        const confirmPassword =
          typeof body.confirmPassword === 'string' ? body.confirmPassword : password;

        if (!USERNAME_RE.test(username)) {
          return sendJson(res, 400, {
            error: 'Username must be 3–32 characters using letters, numbers, underscores, or hyphens.',
          });
        }
        if (password.length < 6 || password.length > 128) {
          return sendJson(res, 400, {
            error: 'Password must be between 6 and 128 characters.',
          });
        }
        if (password !== confirmPassword) {
          return sendJson(res, 400, { error: 'Passwords do not match.' });
        }

        const usernameLower = username.toLowerCase();
        const existing = await db.query(
          'SELECT id FROM users WHERE username_lower = $1',
          [usernameLower]
        );
        if (existing.rows.length > 0) {
          return sendJson(res, 409, {
            error: 'An account with this username already exists.',
          });
        }

        const id = crypto.randomUUID();
        const passwordHash = await hashPassword(password);
        await db.query(
          `INSERT INTO users (id, username, username_lower, password_hash)
           VALUES ($1, $2, $3, $4)`,
          [id, username, usernameLower, passwordHash]
        );

        return sendJson(res, 201, {
          ok: true,
          user: { id, username },
        });
      }

      if (action === 'login') {
        const username = String(body.username || '').trim();
        const password = typeof body.password === 'string' ? body.password : '';

        if (!username || !password) {
          return sendJson(res, 400, { error: 'Please enter both username and password.' });
        }

        const { rows } = await db.query(
          'SELECT id, username, password_hash FROM users WHERE username_lower = $1',
          [username.toLowerCase()]
        );
        const user = rows[0];
        const valid = user ? await verifyPassword(password, user.password_hash) : false;

        if (!valid) {
          return sendJson(res, 401, { error: 'Invalid username or password.' });
        }

        const token = await createAuthSession(user.id);
        setSessionCookie(req, res, token);
        return sendJson(res, 200, {
          ok: true,
          user: { id: user.id, username: user.username },
        });
      }

      if (action === 'logout') {
        await deleteAuthSession(req);
        clearSessionCookie(req, res);
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'Invalid auth action.' });
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('API /api/auth error:', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
};
