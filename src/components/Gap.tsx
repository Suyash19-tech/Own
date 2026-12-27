import { useState } from 'react';

const GAPS = [
  { days: 7, label: 'Every week' },
  { days: 10, label: '10 days' },
  { days: 15, label: '15 days' },
];

/** How often a circle shares. */
export function Gap({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(!GAPS.some((g) => String(g.days) === value));
  return (
    <fieldset>
      <legend>Then repeat</legend>
      <div className="choices">
        {GAPS.map((g) => (
          <button
            key={g.days}
            type="button"
            className="chip"
            aria-pressed={!custom && value === String(g.days)}
            onClick={() => {
              setCustom(false);
              onChange(String(g.days));
            }}
          >
            {g.label}
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={custom} onClick={() => setCustom(true)}>
          Custom
        </button>
      </div>
      {custom && (
        <label className="field inline">
          Every <input type="number" required min={1} max={90} value={value} onChange={(e) => onChange(e.target.value)} /> days
        </label>
      )}
    </fieldset>
  );
}
