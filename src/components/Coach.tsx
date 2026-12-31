import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { runAgents, type Agent } from '../lib/agents';
import { askCoach, keepAdvice, lastAdvice, type Kept } from '../lib/ai';
import { history } from '../lib/history';
import { useAccount } from '../lib/session';
import { actions, ME, useStore } from '../lib/store';
import { toast } from '../lib/toast';

/** Below this there is nothing to notice yet. */
const ENOUGH = 3;
/** They look again by themselves once things have changed and a day has passed. Sooner takes a press. */
const REST = 20 * 60 * 60 * 1000;
/** Lets someone finish writing before they read. */
const PAUSE = 4000;

const AT_WORK: [Agent, string][] = [
  ['analyser', 'Analyser reads your reports'],
  ['recommender', 'Recommender looks for next steps'],
  ['reviewer', 'Reviewer throws out the weak ones'],
];

/** Three agents read my own reports, never my friends': what is true, what to do about it, and whether that would work. */
export function Coach() {
  const uid = useAccount()?.id;
  return uid ? <Look key={uid} uid={uid} /> : null;
}

function Look({ uid }: { uid: string }) {
  const s = useStore();
  const navigate = useNavigate();
  const [advice, setAdvice] = useState<Kept | null>(() => lastAdvice(uid));
  const [step, setStep] = useState<Agent | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(s);
  const kept = useRef(advice);
  useEffect(() => {
    latest.current = s;
    kept.current = advice;
  });

  const reports = history(s);
  const about = JSON.stringify([s.ambitions[ME]?.text, reports]);
  const enough = reports.reduce((n, r) => n + r.well.length + r.wrong.length + r.improve.length + r.done.length, 0) >= ENOUGH;
  const changed = advice?.about !== about;
  const busy = step !== null;

  const look = useCallback(async () => {
    setError('');
    setStep('analyser');
    try {
      const now = latest.current;
      const read = JSON.stringify([now.ambitions[ME]?.text, history(now)]);
      const before = kept.current?.suggested ?? [];
      const said = await runAgents(askCoach, now, before, setStep);
      const next: Kept = { ...said, uid, about: read, at: Date.now(), suggested: [...before, ...said.steps.map((x) => x.do)].slice(-12) };
      setAdvice(next);
      keepAdvice(next);
    } catch (e) {
      setError((e as { status?: number }).status === 429 ? 'The free AI limit is used up for now. Try again later.' : 'The AI didn’t answer. Try again in a bit.');
    }
    setStep(null);
  }, [uid]);

  const at = advice?.at ?? 0;
  useEffect(() => {
    if (!enough || !changed || busy || error) return;
    if (Date.now() - at < REST) return;
    const t = setTimeout(look, PAUSE);
    return () => clearTimeout(t);
  }, [about, enough, changed, busy, error, at, look]);

  const out = advice?.dropped.length ?? 0;
  return (
    <section className="sheet coach" aria-labelledby="coach-h" aria-busy={busy}>
      <div className="sheet-head">
        <h2 id="coach-h">What stands out</h2>
        {enough && !busy && (error || (advice && changed)) && (
          <button className="btn btn-sm" onClick={look}>
            {advice ? 'Look again' : 'Try again'}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {error && (
          <p className="help" data-error="">
            {error}
          </p>
        )}
        {!enough && !advice && <p className="quiet">Write a few more notes, and AI works out what matters in them and what to do next.</p>}
        {busy && (
          <ol className="agents">
            {AT_WORK.map(([id, label], i) => {
              const now = AT_WORK.findIndex(([a]) => a === step);
              return (
                <li key={id} data-state={i < now ? 'done' : i === now ? 'now' : undefined}>
                  <i>{i < now && <Check size={12} strokeWidth={3.5} aria-hidden="true" />}</i> {label}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {advice && !busy && (
        <div className="found">
          <div>
            <p className="noticed">{advice.headline}</p>
            {advice.question && (
              <div className="asks">
                <p>{advice.question}</p>
                <button className="link" onClick={() => navigate('/', { state: { write: true } })}>
                  Answer in your notes
                </button>
              </div>
            )}
          </div>
          <div>
            <h3>What to do next</h3>
            {advice.steps.length ? (
              <ul className="steps">
                {advice.steps.map((x) => {
                  const added = s.todos.some((t) => t.text === x.do);
                  return (
                    <li key={x.do}>
                      <p>
                        {x.do} <small>{x.why}</small>
                      </p>
                      <button
                        className="chip"
                        disabled={added}
                        aria-label={added ? `On your list: ${x.do}` : `Add to to-do: ${x.do}`}
                        onClick={() => {
                          actions.addTodo(x.do);
                          toast('Added to your to-dos');
                        }}
                      >
                        {added ? 'On your list' : (
                          <>
                            <Plus size={16} aria-hidden="true" /> To do
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="quiet">Nothing good enough yet. Answer the question, and it can do better.</p>
            )}
          </div>
          <details className="more">
            <summary>How it got there</summary>
            {advice.patterns.length > 0 && (
              <ul className="patterns">
                {advice.patterns.map((p) => (
                  <li key={p.text}>
                    {p.text} <small>{p.days.join(', ')}</small>
                  </li>
                ))}
              </ul>
            )}
            {advice.ambition && <p>{advice.ambition}</p>}
            {!!advice.before?.length && (
              <p className="quiet">
                It remembered {advice.before.length} earlier {advice.before.length === 1 ? 'suggestion' : 'suggestions'}. You did {advice.before.filter((x) => x === 'done').length}.
              </p>
            )}
            <h3>Left out</h3>
            {!advice.reviewed ? (
              <p className="quiet">Could not check these this time.</p>
            ) : out ? (
              <ul className="dropped">
                {advice.dropped.slice(0, 3).map((x) => (
                  <li key={x.do}>
                    <s>{x.do}</s> {x.problem}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">Checked each of these. None had to go.</p>
            )}
          </details>
        </div>
      )}
    </section>
  );
}
