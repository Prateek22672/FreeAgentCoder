const express = require('express');
const tasks = require('./tasks');

const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ name: 'tasks-api', routes: ['/tasks', '/tasks/:id'] });
});

app.get('/tasks', (req, res) => {
  res.json(tasks.list(req.query.status));
});

app.get('/tasks/:id', (req, res) => {
  res.json(tasks.find(Number(req.params.id)) || null);
});

app.post('/tasks', (req, res) => {
  res.json(tasks.add(req.body.title));
});

app.put('/tasks/:id', (req, res) => {
  const task = tasks.update(Number(req.params.id), req.body);
  res.json(task || null);
});

app.delete('/tasks/:id', (req, res) => {
  tasks.remove(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = app;
