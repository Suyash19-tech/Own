import { useEffect, useId, useRef, useState } from 'react';
import { planIdeas } from '../lib/ai';
import type { Ideas } from '../lib/ai-types';
import { countdown, shortDate } from '../lib/dates';
import { KEPT } from '../lib/message';
import { useAccount } from '../lib/session';
import { actions, answerIn, duePledge, isSent, ME, notesOf, openReport, pastReports, pledgeOf, pledgeSlot, promiseLeft, today, useStore, type Kept, type Plan, type Slot, type State } from '../lib/store';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';

type Step = 'closer' | 'answer' | 'pick' | 'plan';

/** What I wrote under "To improve", in this report and the one before. */
function candidates(s: State): string[] {
  const reports = [openReport(s), ...pastReports(s).slice(0, 1)];
  const texts = reports.flatMap((r) => notesOf(s, r.id)).filter((n) => n.bucket === 'improve').map((n) => n.text);
  return [...new Set(texts)].filter((t) => t.length <= 200).slice(0, 6);
}

const WHY: Record<Kept, string> = { yes: 'What helped you keep it?', partly: 'What got in the way the other times?', no: 'What got in the way?' };
type Next = 'same' | 'edit' | 'new';
const NEXT: Record<Kept, [Next, string][]> = {
  yes: [['same', 'Keep it going'], ['edit', 'Make it harder'], ['new', 'Pick a new one']],
  partly: [['same', 'Keep it, change the plan'], ['edit', 'Make it smaller'], ['new', 'Let it go']],
  no: [['same', 'Keep it, change the plan'], ['edit', 'Make it smaller'], ['new', 'Let it go']],
};

interface Props {
  /** where a new promise goes */
  slot: Slot;
  start: Step;
  onClose: () => void;
  /** runs after the last step */
  onDone: () => void;
}

/**
 * What a report asks before it goes out: did it bring me closer, was the promise kept, what is the next one, and what
 * gets in its way. Each step is kept as it is done.
 */
export function PledgeDialog({ slot, start, onClose, onDone }: Props) {
  const s = useStore();
  const [step, setStep] = useState<Step>(start);
  // Held on to, because answering changes which promise is due.
  const [due] = useState(() => duePledge(s));
  const [draft, setDraft] = useState(() => pledgeOf(s, slot.home, slot.atOnce)?.text ?? '');
  const made = pledgeOf(s, slot.home, slot.atOnce) ?? due;

  const promise = (text: string) => {
    actions.pledge(slot, text);
    setStep('plan');
  };

  const ambition = s.ambitions[ME];
  if (step === 'closer' && ambition) {
    const go = () => {
      const next = promiseLeft(s);
      if (next) setStep(next);
      else onDone();
    };
    return (
      <Dialog key="closer" title="Did this bring you closer?" onClose={onClose}>
        <div className="word">
          <p className="quiet">You are working towards</p>
          <p className="big">{ambition.text}</p>
        </div>
        <div className="choices" role="group" aria-label="Did this bring you closer?">
          {(['yes', 'partly', 'no'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              onClick={() => {
                actions.setCloser(k);
                go();
              }}
            >
              {{ yes: 'Yes', partly: 'A little', no: 'No' }[k]}
            </button>
          ))}
        </div>
        <p className="help">Only you see this.</p>
        <div className="dialog-foot">
          <button type="button" className="link" onClick={go}>
            Skip
          </button>
        </div>
      </Dialog>
    );
  }
  if (step === 'answer' && due)
    return (
      <Dialog key="answer" title="Did it happen?" onClose={onClose}>
        <Answer
          text={due.text}
          before={due.answer}
          onDone={(kept, why, next) => {
            actions.answerPledge(due.id, kept, why);
            if (next === 'same') return promise(due.text);
            if (next === 'edit') setDraft(due.text);
            setStep('pick');
          }}
        />
      </Dialog>
    );
  if (step === 'plan' && made)
    return (
      <Dialog key="plan" title="What’s in the way?" onClose={onClose}>
        <PlanForm
          text={made.text}
          before={made.plan ?? (due?.text === made.text ? due.plan : undefined)}
          failed={due?.id !== made.id && due?.answer && due.answer.kept !== 'yes' ? due.plan : undefined}
          onSave={(plan) => {
            actions.planPledge(made.id, plan);
            onDone();
          }}
          onSkip={onDone}
        />
      </Dialog>
    );
  return (
    <Dialog key="pick" title="Pick one promise" onClose={onClose}>
      <Pick
        slot={slot}
        draft={draft}
        onPick={promise}
        onSkip={() => {
          const old = pledgeOf(s, slot.home, slot.atOnce);
          if (old) actions.dropPledge(old.id);
          onDone();
        }}
      />
    </Dialog>
  );
}

/** One line that grows when it needs to. Enter still sends the form. */
function Line({ max, value, onChange, describedBy, like }: { max: number; value: string; onChange: (text: string) => void; describedBy?: string; like?: string }) {
  return (
    <textarea
      rows={1}
      placeholder={like}
      maxLength={max}
      aria-describedby={describedBy}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}

function Answer({ text, before, onDone }: { text: string; before?: { kept: Kept; why: string }; onDone: (kept: Kept, why: string, next: Next) => void }) {
  const [kept, setKept] = useState<Kept | undefined>(before?.kept);
  const [why, setWhy] = useState(before?.why ?? '');
  const [next, setNext] = useState<Next>('same');
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!kept) return setError('Pick the honest one first.');
        onDone(kept, why, next);
      }}
    >
      <div className="word">
        <p className="quiet">Last time you said</p>
        <p className="big">{text}</p>
      </div>
      <div className="choices" role="group" aria-label="Did it happen?">
        {(['yes', 'partly', 'no'] as const).map((k) => (
          <button
            key={k}
            type="button"
            className="chip"
            aria-pressed={kept === k}
            onClick={() => {
              setKept(k);
              setError('');
            }}
          >
            {{ yes: 'Yes', partly: 'Partly', no: 'No' }[k]}
          </button>
        ))}
      </div>
      {kept && (
        <>
          <label className="field">
            {WHY[kept]}
            <Line max={300} value={why} onChange={setWhy} />
          </label>
          <p className="help">Whoever gets this report sees your answer and this line.</p>
          <fieldset>
            <legend>What now?</legend>
            <div className="choices">
              {NEXT[kept].map(([id, label]) => (
                <button key={id} type="button" className="chip" aria-pressed={next === id} onClick={() => setNext(id)}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <p className="help" data-error="" aria-live="polite">
        {error}
      </p>
      <div className="dialog-foot">
        <button className="btn">Continue</button>
      </div>
    </form>
  );
}

function Pick({ slot, draft, onPick, onSkip }: { slot: Slot; draft: string; onPick: (text: string) => void; onSkip: () => void }) {
  const s = useStore();
  const [text, setText] = useState(draft);
  const [error, setError] = useState('');
  const list = candidates(s);
  const open = openReport(s);
  const late = slot.home !== open.id;
  const report = s.reports.find((r) => r.id === slot.home);
  const ambition = s.ambitions[ME];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return setError('Pick one, or write your own.');
        onPick(text);
      }}
    >
      <p className="lead">
        {slot.atOnce
          ? `Just one. It starts now, and you answer for it on ${shortDate(open.day)}.`
          : late
          ? `Just one. You answer for it in your ${shortDate(open.day)} report.${report && isSent(report) ? ` Circles that got the ${shortDate(report.day)} one can see it.` : ''}`
          : 'Just one. Your next report opens with it, and whoever gets this report sees it.'}
      </p>
      {ambition && (
        <p className="lead">
          Pick the one that brings you closer to “{ambition.text}”.
        </p>
      )}
      {list.length > 0 && (
        <ul className="options">
          {list.map((t) => (
            <li key={t}>
              <button
                type="button"
                aria-pressed={text === t}
                onClick={() => {
                  setText(t);
                  setError('');
                }}
              >
                {t}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="field">
        {list.length ? 'Make it your own' : 'What will you change?'}
        <input
          maxLength={200}
          value={text}
          placeholder="Phone off by 11"
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
        />
      </label>
      <p className="help" data-error="" aria-live="polite">
        {error}
      </p>
      <div className="dialog-foot">
        <button type="button" className="link" onClick={onSkip}>
          Not this time
        </button>
        <button className="btn">Promise this</button>
      </div>
    </form>
  );
}

function PlanForm({ text, before, failed, onSave, onSkip }: { text: string; before?: Plan; failed?: Plan; onSave: (plan: Plan) => void; onSkip: () => void }) {
  const s = useStore();
  const signedIn = !!useAccount();
  const [plan, setPlan] = useState<Plan>(before ?? { obstacle: '', hands: '', when: '', then: '' });
  const [ideas, setIdeas] = useState<Ideas | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const help = useId();
  const latest = useRef(s);
  useEffect(() => {
    latest.current = s;
  });
  const put = (patch: Partial<Plan>) => {
    setPlan((p) => ({ ...p, ...patch }));
    setError('');
  };

  // Once they stop typing, the AI reads the obstacle and offers ways around it. Nothing they wrote is replaced.
  const obstacle = plan.obstacle.trim();
  useEffect(() => {
    if (!signedIn || obstacle.length < 8) return;
    let gone = false;
    const t = setTimeout(async () => {
      setBusy(true);
      const got = await planIdeas(latest.current, text, obstacle, failed);
      if (gone) return;
      setBusy(false);
      setIdeas(got);
    }, 1200);
    return () => {
      gone = true;
      clearTimeout(t);
      setBusy(false);
    };
  }, [signedIn, obstacle, text, failed]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!plan.when.trim() || !plan.then.trim()) return setError('Fill in both parts of the plan first.');
        onSave(plan);
      }}
    >
      <p className="lead">
        For “{text}”. Only you see this part.
      </p>
      <label className="field">
        What really stops you?
        <Line max={300} like="I’m tired after work" value={plan.obstacle} onChange={(obstacle) => put({ obstacle })} />
      </label>
      {ideas && ideas.seen.length > 0 && <p className="help">This came up before too: {ideas.seen.join(', ')}.</p>}
      <label className="field">
        Which part is in your hands?
        <Line max={200} like="When I start" value={plan.hands} onChange={(hands) => put({ hands })} />
      </label>
      <div className="ideas" aria-live="polite">
        {busy ? (
          <p className="help">Looking for ways around it…</p>
        ) : (
          ideas && (
            <div className="choices" role="group" aria-label="Ideas from AI. Picking one fills in the plan.">
              {ideas.ways.map((w) => (
                <button key={w.hands} type="button" className="chip" aria-pressed={plan.hands === w.hands && plan.then === w.then} onClick={() => put(w)}>
                  {w.hands}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      <div className="if-then">
        <label className="field">
          If this happens
          <Line max={200} describedBy={help} like="I sit down on the sofa" value={plan.when} onChange={(when) => put({ when })} />
        </label>
        <label className="field">
          Then
          <Line max={200} describedBy={help} like="open the laptop for ten minutes first" value={plan.then} onChange={(then) => put({ then })} />
        </label>
      </div>
      <p className="help" id={help} data-error="" aria-live="polite">
        {error}
      </p>
      <div className="dialog-foot">
        <button type="button" className="link" onClick={onSkip}>
          Skip
        </button>
        <button className="btn">Save my plan</button>
      </div>
    </form>
  );
}

/** Peeks out from under the writing sheet: the one promise, until it is answered. */
export function PledgeTray() {
  const s = useStore();
  const [open, setOpen] = useState<Step | null>(null);
  // The report it belongs to is settled when the dialog opens: making the promise would change the answer.
  const [slot, setSlot] = useState<Slot>({ home: '', atOnce: false });
  if (s.noPledges) return null;

  const report = openReport(s);
  const now = today();
  const due = duePledge(s);
  const next = pledgeOf(s, report.id);
  const shown = due && !due.answer ? due : next;
  const answered = answerIn(s, report.id);
  // Until its report closes, a promise that began at once has been read by nobody, so its words can still change.
  const fresh = !!shown?.atOnce && shown.madeIn === report.id && !shown.answer;
  const start = (step: Step) => {
    setSlot(fresh && step !== 'answer' ? { home: report.id, atOnce: true } : pledgeSlot(s));
    setOpen(step);
  };
  if (!shown && !answered && !candidates(s).length) return null;

  return (
    <div className="tray">
      <div className="tray-word">
        {shown ? (
          <>
            <p className="tray-label">{shown === next ? 'Your promise for next time' : 'Your promise'}</p>
            <p className="big">{shown.text}</p>
            {shown.plan && (
              <p className="tray-plan">
                If {shown.plan.when}, {shown.plan.then}
              </p>
            )}
            <p className="tray-label">
              {shown === next ? `It starts when this report closes, ${countdown(now, report.day)}` : `You answer for it on ${shortDate(report.day)}, ${countdown(now, report.day)}`}
            </p>
          </>
        ) : answered?.answer ? (
          <>
            <p className="tray-label">You promised “{answered.text}”</p>
            <p className="big">{KEPT[answered.answer.kept]}</p>
          </>
        ) : (
          <>
            <p className="tray-label">Of everything you want to change</p>
            <p className="big">Promise just one</p>
          </>
        )}
      </div>
      <div className="tray-tools">
        {shown && shown !== next && shown.set < now && (
          <button className="chip" onClick={() => start('answer')}>
            Answer now
          </button>
        )}
        {shown && (
          <button className="chip" onClick={() => start(shown === next || fresh ? 'pick' : 'plan')}>
            {shown === next || fresh ? 'Change' : shown.plan ? 'Change plan' : 'Make a plan'}
          </button>
        )}
        {!shown && answered && (
          <button className="chip" onClick={() => start('answer')}>
            Change answer
          </button>
        )}
        {!shown && (
          <button className="chip" onClick={() => start('pick')}>
            {answered ? 'Pick the next one' : 'Pick one'}
          </button>
        )}
      </div>
      {open && (
        <PledgeDialog
          slot={slot}
          start={open}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast('Saved');
          }}
        />
      )}
    </div>
  );
}
