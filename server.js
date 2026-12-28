require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const dbHandler = require('./api/db');
const authHandler = require('./api/auth');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/api/auth') {
    return authHandler(req, res);
  }

  if (url.pathname === '/api/db') {
    return dbHandler(req, res);
  }

  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  const resolved = path.normalize(path.join(ROOT_DIR, filePath));

  if (!resolved.startsWith(ROOT_DIR) || resolved.includes(`${path.sep}.env`)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.statusCode = err.code === 'ENOENT' ? 404 : 500;
      return res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
    }
    const ext = path.extname(resolved).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Logbook running at http://localhost:${PORT}`);
});
