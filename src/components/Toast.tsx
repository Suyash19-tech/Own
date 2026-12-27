import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ToastMessage } from '../lib/toast';

export function Toast() {
  const [msg, setMsg] = useState<ToastMessage | null>(null);
  const [host, setHost] = useState<Element>(document.body);

  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      const { detail } = e as CustomEvent<ToastMessage>;
      clearTimeout(timer);
      // Everything outside an open dialog is out of reach, so Undo has to appear inside it.
      setTimeout(() => {
        setHost(document.querySelector('dialog[open]') ?? document.body);
        setMsg(detail);
      });
      timer = window.setTimeout(() => setMsg(null), 6000);
    };
    window.addEventListener('assa:toast', show);
    return () => {
      window.removeEventListener('assa:toast', show);
      clearTimeout(timer);
    };
  }, []);

  return createPortal(
    <div className="toast-slot" aria-live="polite">
      {msg && (
        <div className="toast">
          {msg.text}
          {msg.undo && (
            <button
              onClick={() => {
                msg.undo?.();
                setMsg(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>,
    host,
  );
}
