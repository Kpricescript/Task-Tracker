import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer } from '../src/server.js';
import { TaskStore } from '../src/store.js';

let server;
let base;

before(async () => {
  server = createServer(new TaskStore());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function call(method, path, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(base + path, options);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

describe('API', () => {
  it('GET /health returns ok', async () => {
    const res = await call('GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  it('creates, reads, updates and deletes a task', async () => {
    const created = await call('POST', '/tasks', { title: 'Ship it', priority: 'high', due: '2026-12-01' });
    assert.equal(created.status, 201);
    const id = created.body.id;

    const fetched = await call('GET', `/tasks/${id}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.title, 'Ship it');

    const updated = await call('PATCH', `/tasks/${id}`, { status: 'done' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.status, 'done');
    assert.notEqual(updated.body.completedAt, null);

    const deleted = await call('DELETE', `/tasks/${id}`);
    assert.equal(deleted.status, 204);

    const gone = await call('GET', `/tasks/${id}`);
    assert.equal(gone.status, 404);
  });

  it('lists with filters and sorting from the query string', async () => {
    await call('POST', '/tasks', { title: 'filter-low', priority: 'low' });
    await call('POST', '/tasks', { title: 'filter-high', priority: 'high' });
    const high = await call('GET', '/tasks?priority=high');
    assert.equal(high.status, 200);
    assert.ok(high.body.length >= 1);
    assert.ok(high.body.every((t) => t.priority === 'high'));

    const sorted = await call('GET', '/tasks?sort=priority');
    assert.equal(sorted.body[0].priority, 'high');
  });

  it('returns 400 with a message for invalid input', async () => {
    const noTitle = await call('POST', '/tasks', { priority: 'low' });
    assert.equal(noTitle.status, 400);
    assert.match(noTitle.body.error, /title/);

    const badSort = await call('GET', '/tasks?sort=banana');
    assert.equal(badSort.status, 400);

    const badJson = await call('POST', '/tasks', '{not json');
    assert.equal(badJson.status, 400);
    assert.match(badJson.body.error, /JSON/);

    const arrayBody = await call('POST', '/tasks', []);
    assert.equal(arrayBody.status, 400);
  });

  it('returns 404 for unknown tasks and routes, 405 for wrong methods', async () => {
    assert.equal((await call('GET', '/tasks/99999')).status, 404);
    assert.equal((await call('PATCH', '/tasks/99999', { title: 'x' })).status, 404);
    assert.equal((await call('DELETE', '/tasks/99999')).status, 404);
    assert.equal((await call('GET', '/nope')).status, 404);
    assert.equal((await call('PUT', '/tasks')).status, 405);
    assert.equal((await call('POST', '/health')).status, 405);
  });

  it('GET /stats summarizes tasks', async () => {
    const res = await call('GET', '/stats');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, res.body.open + res.body.done);
    assert.ok('overdue' in res.body);
    assert.ok('byPriority' in res.body);
  });
});
