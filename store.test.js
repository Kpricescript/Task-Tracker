import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { NotFoundError, TaskStore, ValidationError } from '../src/store.js';

describe('TaskStore.create', () => {
  it('creates a task with defaults', () => {
    const store = new TaskStore();
    const task = store.create({ title: '  Write tests  ' });
    assert.equal(task.id, 1);
    assert.equal(task.title, 'Write tests');
    assert.equal(task.priority, 'medium');
    assert.equal(task.status, 'open');
    assert.equal(task.due, null);
    assert.equal(task.completedAt, null);
  });

  it('assigns increasing ids', () => {
    const store = new TaskStore();
    assert.equal(store.create({ title: 'a' }).id, 1);
    assert.equal(store.create({ title: 'b' }).id, 2);
  });

  it('rejects a missing or blank title', () => {
    const store = new TaskStore();
    assert.throws(() => store.create({}), ValidationError);
    assert.throws(() => store.create({ title: '   ' }), ValidationError);
    assert.throws(() => store.create({ title: 42 }), ValidationError);
  });

  it('rejects a title over 200 characters', () => {
    assert.throws(() => new TaskStore().create({ title: 'x'.repeat(201) }), ValidationError);
  });

  it('rejects a bad priority', () => {
    assert.throws(() => new TaskStore().create({ title: 'a', priority: 'urgent' }), ValidationError);
  });

  it('rejects impossible or badly formatted due dates', () => {
    const store = new TaskStore();
    assert.throws(() => store.create({ title: 'a', due: '2026-02-30' }), ValidationError);
    assert.throws(() => store.create({ title: 'a', due: '11/24/2026' }), ValidationError);
    assert.throws(() => store.create({ title: 'a', due: 20261124 }), ValidationError);
    assert.equal(store.create({ title: 'a', due: '2026-12-31' }).due, '2026-12-31');
  });
});

describe('TaskStore.update', () => {
  it('marks a task done and sets completedAt, then clears it when reopened', () => {
    const store = new TaskStore();
    const { id } = store.create({ title: 'a' });
    const done = store.update(id, { status: 'done' });
    assert.equal(done.status, 'done');
    assert.notEqual(done.completedAt, null);
    const reopened = store.update(id, { status: 'open' });
    assert.equal(reopened.completedAt, null);
  });

  it('changes nothing if any field in the request is invalid', () => {
    const store = new TaskStore();
    const { id } = store.create({ title: 'original', priority: 'low' });
    assert.throws(() => store.update(id, { title: 'new title', priority: 'nope' }), ValidationError);
    const task = store.getCopy(id);
    assert.equal(task.title, 'original');
    assert.equal(task.priority, 'low');
  });

  it('rejects fields that cannot be updated', () => {
    const store = new TaskStore();
    const { id } = store.create({ title: 'a' });
    assert.throws(() => store.update(id, { id: 99 }), ValidationError);
    assert.throws(() => store.update(id, { createdAt: 'x' }), ValidationError);
  });

  it('throws NotFoundError for an unknown id', () => {
    assert.throws(() => new TaskStore().update(5, { title: 'x' }), NotFoundError);
  });
});

describe('TaskStore.list', () => {
  function seeded() {
    const store = new TaskStore();
    store.create({ title: 'no date', priority: 'low' });
    store.create({ title: 'late', priority: 'high', due: '2026-12-20' });
    store.create({ title: 'soon', priority: 'medium', due: '2026-12-01' });
    store.update(1, { status: 'done' });
    return store;
  }

  it('filters by status and priority', () => {
    const store = seeded();
    assert.deepEqual(store.list({ status: 'done' }).map((t) => t.title), ['no date']);
    assert.deepEqual(store.list({ priority: 'high' }).map((t) => t.title), ['late']);
  });

  it('sorts by due date with undated tasks last', () => {
    assert.deepEqual(seeded().list({ sort: 'due' }).map((t) => t.title), ['soon', 'late', 'no date']);
  });

  it('sorts by priority, highest first', () => {
    assert.deepEqual(seeded().list({ sort: 'priority' }).map((t) => t.title), ['late', 'soon', 'no date']);
  });

  it('rejects unknown filter values and sort keys', () => {
    const store = seeded();
    assert.throws(() => store.list({ status: 'maybe' }), ValidationError);
    assert.throws(() => store.list({ sort: 'random' }), ValidationError);
  });

  it('returns copies, so callers cannot change stored tasks', () => {
    const store = seeded();
    store.list()[0].title = 'hacked';
    assert.equal(store.list()[0].title, 'no date');
  });
});

describe('TaskStore.remove and stats', () => {
  it('removes a task', () => {
    const store = new TaskStore();
    const { id } = store.create({ title: 'a' });
    store.remove(id);
    assert.throws(() => store.get(id), NotFoundError);
    assert.throws(() => store.remove(id), NotFoundError);
  });

  it('counts open, done, overdue and priorities', () => {
    const store = new TaskStore();
    store.create({ title: 'overdue', priority: 'high', due: '2026-01-01' });
    store.create({ title: 'upcoming', due: '2026-12-01' });
    store.create({ title: 'finished', priority: 'low', due: '2026-01-01' });
    store.update(3, { status: 'done' });
    assert.deepEqual(store.stats('2026-06-01'), {
      total: 3,
      open: 2,
      done: 1,
      overdue: 1,
      byPriority: { low: 1, medium: 1, high: 1 },
    });
  });
});

describe('TaskStore persistence', () => {
  it('saves to disk and reloads, keeping the id counter', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tasks-'));
    try {
      const file = join(dir, 'tasks.json');
      const first = new TaskStore(file);
      first.create({ title: 'keep me', priority: 'high' });
      first.create({ title: 'delete me' });
      first.remove(2);

      const second = new TaskStore(file);
      assert.deepEqual(second.list().map((t) => t.title), ['keep me']);
      assert.equal(second.create({ title: 'next' }).id, 3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
