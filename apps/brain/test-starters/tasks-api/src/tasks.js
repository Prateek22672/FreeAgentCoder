// The tasks live in memory: they start again when the server restarts.
let nextId = 4;

const tasks = [
  { id: 1, title: 'Write the weekly update', status: 'open' },
  { id: 2, title: 'Book the meeting room', status: 'done' },
  // Imported from the old list, which had no status.
  { id: 3, title: 'Renew the domain' },
];

function list(status) {
  if (!status) {
    return tasks;
  }
  return tasks.filter((task) => task.status.toLowerCase() === status.toLowerCase());
}

function find(id) {
  return tasks.find((task) => task.id === id);
}

function add(title) {
  const task = { id: nextId++, title, status: 'open' };
  tasks.push(task);
  return task;
}

function update(id, changes) {
  const task = find(id);
  if (task) {
    Object.assign(task, changes);
  }
  return task;
}

function remove(id) {
  const index = tasks.findIndex((task) => task.id === id);
  if (index >= 0) {
    tasks.splice(index, 1);
  }
}

module.exports = { list, find, add, update, remove };
