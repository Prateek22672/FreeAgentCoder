import { useState } from 'react';
import { applyFilter } from './filters.js';

const STARTING_TODOS = [
  { id: 1, text: 'Buy milk', done: false },
  { id: 2, text: 'Call the dentist', done: true },
  { id: 3, text: 'Water the plants', done: false },
  { id: 4, text: 'Pay the electricity bill', done: true },
];

export default function App() {
  const [todos, setTodos] = useState(STARTING_TODOS);
  const [filter, setFilter] = useState('all');
  const [text, setText] = useState('');

  function addTodo(event) {
    event.preventDefault();
    setTodos([...todos, { id: Date.now(), text, done: false }]);
    setText('');
  }

  function toggle(id) {
    setTodos(todos.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo)));
  }

  const shown = applyFilter(todos, filter);

  return (
    <div className="app">
      <h1>MY TODOS</h1>
      <form onSubmit={addTodo}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="What needs doing?" />
        <button type="submit">Add</button>
      </form>

      <div className="filters">
        {['all', 'active', 'completed'].map((name) => (
          <button key={name} className={filter === name ? 'on' : ''} onClick={() => setFilter(name)}>
            {name}
          </button>
        ))}
      </div>

      <ul>
        {shown.map((todo) => (
          <li key={todo.id} className={todo.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={todo.done} onChange={() => toggle(todo.id)} />
              {todo.text}
            </label>
          </li>
        ))}
      </ul>

      <p className="count">{todos.length} items left</p>
    </div>
  );
}
