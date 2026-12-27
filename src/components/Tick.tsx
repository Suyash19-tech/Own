import { Check } from 'lucide-react';

export function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button className="tick" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}>
      <Check size={14} strokeWidth={3} aria-hidden="true" />
    </button>
  );
}
