import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Ambition } from '../components/Ambition';
import { Thread } from '../scene/Thread';
import type { Agent } from '../lib/agents';
import type { Advice, Link, Step } from '../lib/ai-types';
import { about, look, useRun } from '../lib/coach';
import { history } from '../lib/history';
import { SAMPLE_ADVICE } from '../lib/sample-advice';
import { useAccount } from '../lib/session';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';

/** Below this there is nothing to notice yet. */
const ENOUGH = 3;
/** They look again by themselves once things have changed and a day has passed. Sooner takes a press. */
const REST = 20 * 60 * 60 * 1000;
/** Lets a change reach the page before they read. */
const PAUSE = 1500;

const many = (n: number, one: string, more = `${one}s`) => (n ? `${n} ${n === 1 ? one : more}` : '');

/** Each agent: what it is for, what it is doing, and its part of the advice in a few words. */
const TEAM: { id: Agent; name: string; job: string; busy: string; got: (n: number, a?: Advice) => string }[] = [
  {
    id: 'analyser',
    name: 'Analyser',
    job: 'Finds what is true in your reports',
    busy: 'Reading your reports, and looking for what comes back.',
    got: (n) => many(n, 'pattern') || 'No pattern yet',
  },
  {
    id: 'researcher',
    name: 'Researcher',
    job: 'Looks up a page to start from',
    busy: 'Searching the web for a good page to start from.',
    got: (n, a) => (n ? `${many(n, 'page')}${a?.topic ? ` on ${a.topic}` : ''}` : 'Nothing to look up'),
  },
  {
    id: 'recommender',
    name: 'Recommender',
    job: 'Turns it into small steps',
    busy: 'Turning that into things you can do this week.',
    got: (n) => many(n, 'idea') || 'No ideas',
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    job: 'Throws out what is weak',
    busy: 'Checking each idea, and throwing out the weak ones.',
    got: (n, a) => (a && !a.reviewed ? 'Could not check' : n ? `${n} left out` : 'None left out'),
  },
];
const YOU = TEAM.length;

const counts = (a: Advice): Record<Agent, number> => ({
  analyser: a.patterns.length,
  researcher: a.sources?.length ?? 0,
  recommender: a.steps.length + a.dropped.length,
  reviewer: a.dropped.length,
});

const looked = (at: number) => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return `looked ${today ? `at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : `on ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}`;
};

export default function Agents() {
  const uid = useAccount()?.id;
  const s = useStore();
  return uid && !s.sample ? <Live key={uid} uid={uid} /> : <Room advice={SAMPLE_ADVICE} status="an example" />;
}

function Live({ uid }: { uid: string }) {
  const s = useStore();
  const { advice, step, did, error } = useRun(uid);
  const reports = history(s);
  const enough = reports.reduce((n, r) => n + r.well.length + r.wrong.length + r.improve.length + r.done.length, 0) >= ENOUGH;
  const now = about(s);
  const changed = advice?.about !== now;
  const at = advice?.at ?? 0;

  useEffect(() => {
    if (!enough || !changed || step || error || Date.now() - at < REST) return;
    const t = setTimeout(() => void look(uid, s), PAUSE);
    return () => clearTimeout(t);
  }, [uid, s, enough, changed, step, error, at]);

  const status = step ? 'at work' : advice ? looked(advice.at) : enough ? 'ready' : 'waiting for your notes';
  return (
    <Room advice={advice} step={step} did={did} status={status} error={error}>
      {enough && !step && (error || changed) && (
        <button className="btn btn-light" onClick={() => void look(uid, s)}>
          {advice && !error ? 'Look again' : error ? 'Try again' : 'Look now'}
        </button>
      )}
    </Room>
  );
}

interface RoomProps {
  advice: Advice | null;
  status: string;
  step?: Agent | null;
  did?: Partial<Record<Agent, number>>;
  error?: string;
  children?: React.ReactNode;
}

/** The agents along one line, and under it what the chosen one did. */
function Room({ advice, status, step = null, did = {}, error, children }: RoomProps) {
  const [picked, setPicked] = useState(YOU);
  const at = step ? TEAM.findIndex((t) => t.id === step) : -1;
  const stage = step ? at : advice ? YOU : -1;
  const n = advice && !step ? counts(advice) : did;
  const shown = step ? at : picked;

  return (
    <>
      <div className="title-row">
        <h1 className="title">
          Agents <span>{status}</span>
        </h1>
        <div className="title-tools">{children}</div>
      </div>
      <Ambition />
      <div className="line">
        <Thread stage={stage} picked={step ? -1 : picked} label={advice && !step ? String(advice.steps.length) : ''} />
        {TEAM.map((t, i) => {
          const got = n[t.id];
          const skipped = step && i < at && got === undefined;
          return (
            <button key={t.id} disabled={!!step || !advice} aria-pressed={shown === i} data-now={at === i || undefined} onClick={() => setPicked(i)}>
              <b>{t.name}</b>
              <span>{at === i ? 'At work' : got !== undefined ? t.got(got, step ? undefined : (advice ?? undefined)) : skipped ? t.got(0) : t.job}</span>
            </button>
          );
        })}
        <button disabled={!!step || !advice} aria-pressed={!step && picked === YOU} onClick={() => setPicked(YOU)}>
          <b>For you</b>
          <span>{advice && !step ? many(advice.steps.length, 'thing to do', 'things to do') || 'Nothing good enough' : 'What is left at the end'}</span>
        </button>
      </div>

      <section className="sheet work" aria-live="polite" aria-busy={!!step}>
        {error && (
          <p className="help" data-error="">
            {error}
          </p>
        )}
        {step ? <p className="noticed">{TEAM[at].busy}</p> : advice ? <Work key={picked} advice={advice} picked={picked} /> : !error && <Waiting ready={status === 'ready'} />}
      </section>
    </>
  );
}

function Waiting({ ready }: { ready: boolean }) {
  const navigate = useNavigate();
  if (ready) return <p className="noticed">There is enough to read. They are about to start.</p>;
  return (
    <>
      <p className="noticed">Write a few lines about your week, good and bad. Then these four have something to read.</p>
      <button className="btn" onClick={() => navigate('/', { state: { write: true } })}>
        Write in your report
      </button>
    </>
  );
}

/** Opens beside the app, and does not tell the page where someone came from. */
const Out = ({ link }: { link: Link }) => (
  <a className="link" href={link.url} target="_blank" rel="noopener noreferrer">
    {link.title}
  </a>
);

function Work({ advice, picked }: { advice: Advice; picked: number }) {
  if (picked === YOU) return <ForYou advice={advice} />;
  const { id, name } = TEAM[picked];
  return (
    <div className="bench">
      {id === 'analyser' && <AnalyserWork name={name} advice={advice} />}
      {id === 'researcher' && <ResearcherWork name={name} advice={advice} />}
      {id === 'recommender' && <RecommenderWork name={name} advice={advice} />}
      {id === 'reviewer' && <ReviewerWork name={name} advice={advice} />}
    </div>
  );
}

const Head = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div>
    <h2>{name}</h2>
    <p className="quiet">{children}</p>
  </div>
);

function ForYou({ advice }: { advice: Advice }) {
  const s = useStore();
  const navigate = useNavigate();
  return (
    <div className="found">
      <div>
        <h3>What stands out</h3>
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
                    {x.link && (
                      <small>
                        <Out link={x.link} /> {x.link.site}
                      </small>
                    )}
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
                    {added ? (
                      'On your list'
                    ) : (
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
          <p className="quiet">Nothing good enough yet. Answer the question, and they can do better.</p>
        )}
      </div>
    </div>
  );
}

type Part = { name: string; advice: Advice };

function AnalyserWork({ name, advice }: Part) {
  return (
    <>
      <Head name={name}>Reads your last reports side by side. It only calls something a pattern when two of them show it.</Head>
      <div>
        {advice.patterns.length ? (
          <ul className="patterns">
            {advice.patterns.map((p) => (
              <li key={p.text}>
                {p.text} <small>{p.days.join(', ')}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>{advice.corrected ? 'No pattern held up against your reports this time.' : 'No pattern yet. That takes at least two reports.'}</p>
        )}
        {advice.cause && (
          <>
            <h3>What you say is behind it</h3>
            <p>{advice.cause}</p>
          </>
        )}
        {advice.ambition && (
          <>
            <h3>Towards your ambition</h3>
            <p>{advice.ambition}</p>
          </>
        )}
      </div>
    </>
  );
}

function ResearcherWork({ name, advice }: Part) {
  return (
    <>
      <Head name={name}>Searches when you are learning something. Only its name goes to the web, never your notes.</Head>
      <div>
        {advice.sources?.length ? (
          <>
            <h3>Looked up “{advice.topic}”</h3>
            <ul className="patterns">
              {advice.sources.map((x) => (
                <li key={x.url}>
                  <Out link={x} />
                  <small>
                    {x.what} ({x.site})
                  </small>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{advice.topic ? `Found no good page on “${advice.topic}” this time.` : 'Nothing to look up this time. Write down what you are learning, and it finds a place to start.'}</p>
        )}
      </div>
    </>
  );
}

function RecommenderWork({ name, advice }: Part) {
  const before = advice.before ?? [];
  const ideas: (Step & { out?: boolean })[] = [...advice.steps, ...advice.dropped.map((x) => ({ ...x, out: true }))];
  return (
    <>
      <Head name={name}>
        Looks for things small enough to start today.
        {before.length > 0 && ` It remembered ${many(before.length, 'earlier idea')}, and you did ${before.filter((x) => x === 'done').length}.`}
      </Head>
      <ul className="patterns">
        {ideas.map((x) => (
          <li key={x.do}>
            {x.out ? <s>{x.do}</s> : x.do} <small>{x.why}</small>
          </li>
        ))}
      </ul>
    </>
  );
}

function ReviewerWork({ name, advice }: Part) {
  return (
    <>
      <Head name={name}>A different model, so it does not share the others’ blind spots. It checks what they say against your reports.</Head>
      <div>
        {!advice.reviewed ? (
          <p>It could not check the ideas this time, so take them with a pinch of salt.</p>
        ) : advice.dropped.length ? (
          <ul className="patterns">
            {advice.dropped.map((x) => (
              <li key={x.do}>
                <s>{x.do}</s> <small>{x.problem}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>Checked every idea. None had to go.</p>
        )}
        {!!advice.corrected && (
          <>
            <h3>Claims taken out</h3>
            <p>{many(advice.corrected, 'thing')} the Analyser said that your reports do not.</p>
          </>
        )}
      </div>
    </>
  );
}
