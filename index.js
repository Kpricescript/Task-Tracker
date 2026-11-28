import { createServer } from './server.js';
import { TaskStore } from './store.js';

const port = Number(process.env.PORT) || 3000;
const dataFile = process.env.DATA_FILE || 'tasks.json';

const store = new TaskStore(dataFile);
const server = createServer(store);

server.listen(port, () => {
  console.log(`Task Tracker API listening on http://localhost:${port} (data: ${dataFile})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
