import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export class ValidationError extends Error {}
export class NotFoundError extends Error {}

export const PRIORITIES = ['low', 'medium', 'high'];
export const STATUSES = ['open', 'done'];
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const UPDATABLE_FIELDS = ['title', 'priority', 'due', 'status'];

function validateTitle(title) {
  if (typeof title !== 'string' || title.trim() === '') {
    throw new ValidationError('title is required');
  }
  if (title.trim().length > 200) {
    throw new ValidationError('title must be 200 characters or fewer');
  }
  return title.trim();
}

function validatePriority(priority) {
  if (!PRIORITIES.includes(priority)) {
    throw new ValidationError(`priority must be one of: ${PRIORITIES.join(', ')}`);
  }
  return priority;
}

function validateStatus(status) {
  if (!STATUSES.includes(status)) {
    throw new ValidationError(`status must be one of: ${STATUSES.join(', ')}`);
  }
  return status;
}

// A due date is either null or a real calendar date written as YYYY-MM-DD.
function validateDue(due) {
  if (due === null) return null;
  const looksRight = typeof due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(due);
  const parsed = looksRight ? new Date(`${due}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== due) {
    throw new ValidationError('due must be a real date in YYYY-MM-DD format, or null');
  }
  return due;
}

export class TaskStore {
  /**
   * @param {string | null} filePath  JSON file to persist to. Pass null to keep tasks in memory only.
   */
  constructor(filePath = null) {
    this.filePath = filePath;
    this.tasks = [];
    this.nextId = 1;
    if (filePath && existsSync(filePath)) {
      const saved = JSON.parse(readFileSync(filePath, 'utf8'));
      this.tasks = saved.tasks;
      this.nextId = saved.nextId;
    }
  }

  #save() {
    if (!this.filePath) return;
    // Write to a temp file first so a crash can't leave a half-written data file.
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify({ nextId: this.nextId, tasks: this.tasks }, null, 2));
    renameSync(tmp, this.filePath);
  }

  create({ title, priority = 'medium', due = null } = {}) {
    const task = {
      id: this.nextId,
      title: validateTitle(title),
      priority: validatePriority(priority),
      due: validateDue(due),
      status: 'open',
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    this.nextId += 1;
    this.tasks.push(task);
    this.#save();
    return { ...task };
  }

  get(id) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) throw new NotFoundError(`task ${id} not found`);
    return task;
  }

  getCopy(id) {
    return { ...this.get(id) };
  }

  list({ status, priority, sort = 'created' } = {}) {
    if (status !== undefined) validateStatus(status);
    if (priority !== undefined) validatePriority(priority);
    if (!['created', 'due', 'priority'].includes(sort)) {
      throw new ValidationError('sort must be one of: created, due, priority');
    }

    let result = this.tasks.filter(
      (t) => (status === undefined || t.status === status) && (priority === undefined || t.priority === priority),
    );

    if (sort === 'due') {
      // Earliest due date first; tasks with no due date go last.
      result = result.sort((a, b) => {
        if (a.due === b.due) return a.id - b.id;
        if (a.due === null) return 1;
        if (b.due === null) return -1;
        return a.due < b.due ? -1 : 1;
      });
    } else if (sort === 'priority') {
      result = result.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.id - b.id);
    } else {
      result = result.sort((a, b) => a.id - b.id);
    }
    return result.map((t) => ({ ...t }));
  }

  update(id, patch) {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new ValidationError('request body must be a JSON object');
    }
    const unknown = Object.keys(patch).filter((k) => !UPDATABLE_FIELDS.includes(k));
    if (unknown.length > 0) {
      throw new ValidationError(`cannot update: ${unknown.join(', ')}`);
    }

    const task = this.get(id);
    // Validate everything before changing anything, so a bad request changes nothing.
    const changes = {};
    if ('title' in patch) changes.title = validateTitle(patch.title);
    if ('priority' in patch) changes.priority = validatePriority(patch.priority);
    if ('due' in patch) changes.due = validateDue(patch.due);
    if ('status' in patch) changes.status = validateStatus(patch.status);

    Object.assign(task, changes);
    if (changes.status === 'done' && task.completedAt === null) {
      task.completedAt = new Date().toISOString();
    } else if (changes.status === 'open') {
      task.completedAt = null;
    }
    this.#save();
    return { ...task };
  }

  remove(id) {
    const index = this.tasks.findIndex((t) => t.id === id);
    if (index === -1) throw new NotFoundError(`task ${id} not found`);
    this.tasks.splice(index, 1);
    this.#save();
  }

  stats(today = new Date().toISOString().slice(0, 10)) {
    const byPriority = { low: 0, medium: 0, high: 0 };
    let open = 0;
    let overdue = 0;
    for (const t of this.tasks) {
      byPriority[t.priority] += 1;
      if (t.status === 'open') {
        open += 1;
        if (t.due !== null && t.due < today) overdue += 1;
      }
    }
    return { total: this.tasks.length, open, done: this.tasks.length - open, overdue, byPriority };
  }
}
