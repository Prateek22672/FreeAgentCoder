// Which todos each filter button shows.
export function applyFilter(todos, filter) {
  if (filter === 'active') {
    return todos.filter((todo) => todo.done);
  }
  if (filter === 'completed') {
    return todos.filter((todo) => !todo.done);
  }
  return todos;
}
