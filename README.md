# Task Tracker API

A small REST API for tracking tasks, written in plain Node.js with no dependencies. Tasks have a title, priority, optional due date, and a status. They're saved to a JSON file, so they survive restarts.

I wrote it to practice building an API from the ground up: routing, input validation, error handling, and tests, without a framework doing the work for me.

## Features

- Create, read, update, and delete tasks
- Filter by status or priority, and sort by creation order, due date, or priority
- Stats endpoint with open, done, and overdue counts
- Strict validation with clear error messages (blank titles, impossible dates like `2026-02-30`, unknown fields)
- A failed update changes nothing, even if only one field in the request was bad
- Data saved with a write-then-rename step so a crash can't corrupt the file
- 24 tests using Node's built-in test runner

## Requirements

Node.js 20 or newer. Nothing to install.

## Run it

```bash
npm start
```

The server listens on port 3000 and stores data in `tasks.json`. Change either with environment variables:

```bash
PORT=8080 DATA_FILE=./my-tasks.json npm start
```

## Run the tests

```bash
npm test
```

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Returns `{"status":"ok"}` |
| GET | `/stats` | Totals, overdue count, and counts by priority |
| GET | `/tasks` | List tasks. Optional query: `status` (`open`, `done`), `priority` (`low`, `medium`, `high`), `sort` (`created`, `due`, `priority`) |
| POST | `/tasks` | Create a task. Body: `title` (required), `priority` (default `medium`), `due` (`YYYY-MM-DD` or `null`) |
| GET | `/tasks/:id` | Get one task |
| PATCH | `/tasks/:id` | Update any of `title`, `priority`, `due`, `status` |
| DELETE | `/tasks/:id` | Delete a task (returns 204) |

Errors come back as JSON like `{"error": "title is required"}` with status 400 (bad input), 404 (not found), or 405 (wrong method).

### Example session

```bash
$ curl -X POST localhost:3000/tasks -H 'Content-Type: application/json' \
    -d '{"title":"Write project README","priority":"high","due":"2026-12-01"}'
{"id":1,"title":"Write project README","priority":"high","due":"2026-12-01","status":"open","createdAt":"2026-11-24T22:43:48.224Z","completedAt":null}

$ curl -X PATCH localhost:3000/tasks/1 -H 'Content-Type: application/json' -d '{"status":"done"}'
{"id":1,"title":"Write project README","priority":"high","due":"2026-12-01","status":"done","createdAt":"2026-11-24T22:43:48.224Z","completedAt":"2026-11-24T22:43:48.238Z"}

$ curl "localhost:3000/tasks?status=open&sort=due"
[{"id":2,"title":"Clean up old branches","priority":"low","due":null,"status":"open","createdAt":"2026-11-24T22:43:48.232Z","completedAt":null}]

$ curl localhost:3000/stats
{"total":2,"open":1,"done":1,"overdue":0,"byPriority":{"low":1,"medium":0,"high":1}}

$ curl -X POST localhost:3000/tasks -H 'Content-Type: application/json' -d '{"priority":"low"}'
{"error":"title is required"}
```

## How it's organized

```
src/store.js      Task data, validation, filtering, and saving to disk
src/server.js     HTTP routing, JSON parsing, and error responses
src/index.js      Starts the server
test/             Unit tests for the store and tests that call the live API
```

The store knows nothing about HTTP and the server knows nothing about how tasks are saved, so each half can be tested on its own. The API tests start the real server on a random port and make real requests to it.

## Ideas for next steps

- Swap the JSON file for SQLite or Postgres
- Add users and authentication
- Add due-date reminders
- Add a small front end that talks to the API

## License

MIT
