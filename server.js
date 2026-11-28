import http from 'node:http';
import { NotFoundError, ValidationError } from './store.js';

const MAX_BODY_BYTES = 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body) {
  if (status === 204) {
    res.writeHead(204).end();
    return;
  }
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'request body too large');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ValidationError('request body is not valid JSON');
  }
}

/**
 * Build an HTTP server around a TaskStore.
 * Routes:
 *   GET    /health
 *   GET    /stats
 *   GET    /tasks?status=&priority=&sort=
 *   POST   /tasks
 *   GET    /tasks/:id
 *   PATCH  /tasks/:id
 *   DELETE /tasks/:id
 */
export function createServer(store) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const { pathname } = url;
      const method = req.method;

      if (pathname === '/health') {
        if (method !== 'GET') throw new HttpError(405, 'method not allowed');
        return send(res, 200, { status: 'ok' });
      }

      if (pathname === '/stats') {
        if (method !== 'GET') throw new HttpError(405, 'method not allowed');
        return send(res, 200, store.stats());
      }

      if (pathname === '/tasks') {
        if (method === 'GET') {
          const filters = Object.fromEntries(url.searchParams);
          return send(res, 200, store.list(filters));
        }
        if (method === 'POST') {
          const body = await readJson(req);
          if (body === null || typeof body !== 'object' || Array.isArray(body)) {
            throw new ValidationError('request body must be a JSON object');
          }
          return send(res, 201, store.create(body));
        }
        throw new HttpError(405, 'method not allowed');
      }

      const match = pathname.match(/^\/tasks\/(\d+)$/);
      if (match) {
        const id = Number(match[1]);
        if (method === 'GET') return send(res, 200, store.getCopy(id));
        if (method === 'PATCH') return send(res, 200, store.update(id, await readJson(req)));
        if (method === 'DELETE') {
          store.remove(id);
          return send(res, 204);
        }
        throw new HttpError(405, 'method not allowed');
      }

      throw new HttpError(404, 'route not found');
    } catch (err) {
      if (err instanceof ValidationError) return send(res, 400, { error: err.message });
      if (err instanceof NotFoundError) return send(res, 404, { error: err.message });
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'internal server error' });
    }
  });
}
