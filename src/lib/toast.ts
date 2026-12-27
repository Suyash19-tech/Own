export interface ToastMessage {
  text: string;
  undo?: () => void;
}

export function toast(text: string, undo?: () => void) {
  globalThis.window?.dispatchEvent(new CustomEvent<ToastMessage>('assa:toast', { detail: { text, undo } }));
}
