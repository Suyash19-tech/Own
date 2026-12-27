import { Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { AddTodo, TodoRow } from './TodoRow';

/** The dashboard's short list. The full one has its own page. */
export function Todos({ reportId }: { reportId: string }) {
  const { todos } = useStore();
  const list = todos.filter((t) => !t.doneIn || t.doneIn === reportId).sort((a, b) => Number(!!a.doneIn) - Number(!!b.doneIn));
  return (
    <section className="sheet" aria-labelledby="todo-h">
      <div className="sheet-head">
        <h2 id="todo-h">To do</h2>
        <Link className="link" to="/todo">
          Open
        </Link>
      </div>
      <ul className="todos">
        {list.slice(0, 6).map((t) => (
          <TodoRow key={t.id} todo={t} />
        ))}
      </ul>
      {list.length > 6 && <p className="help">{list.length - 6} more</p>}
      <AddTodo placeholder="Add a to-do" />
    </section>
  );
}
