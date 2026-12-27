import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { shortDate } from '../lib/dates';
import { actions, type Todo } from '../lib/store';
import { toast } from '../lib/toast';
import { Tick } from './Tick';

/** Something I said I would do. Ticking it writes it into the open report. */
export function TodoRow({ todo, dated }: { todo: Todo; dated?: boolean }) {
  return (
    <li data-done={!!todo.doneIn || undefined}>
      <Tick
        on={!!todo.doneIn}
        label={todo.text}
        onClick={() => {
          actions.toggleTodo(todo.id);
          if (!todo.doneIn) toast('Said it, did it. It’s in your report.', () => actions.toggleTodo(todo.id));
        }}
      />
      <p>
        {todo.text}
        {dated && todo.set && <small>Since {shortDate(todo.set)}</small>}
      </p>
      <button
        className="icon-btn"
        aria-label={`Delete “${todo.text}”`}
        title="Delete"
        onClick={() => {
          actions.removeTodo(todo.id);
          toast('To-do deleted', () => actions.restoreTodo(todo));
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

export function AddTodo({ placeholder }: { placeholder: string }) {
  const [text, setText] = useState('');
  return (
    <form
      className="todo-add"
      onSubmit={(e) => {
        e.preventDefault();
        actions.addTodo(text);
        setText('');
      }}
    >
      <Plus size={18} aria-hidden="true" />
      <input aria-label="New to-do" placeholder={placeholder} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() && <button className="btn btn-sm">Add</button>}
    </form>
  );
}
