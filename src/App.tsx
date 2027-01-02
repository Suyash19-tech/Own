import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ArenaCanvas } from './scene/ArenaCanvas';
import { FilmCanvas } from './scene/FilmCanvas';
import { Glitter } from './scene/Glitter';
import { Entry } from './components/Entry';
import { Gate } from './components/Gate';
import { Mark } from './components/Mark';
import { Toast } from './components/Toast';
import { usePhase } from './lib/session';
import Dashboard from './pages/Dashboard';
import Reports from './pages/Reports';
import Agents from './pages/Agents';
import Todo from './pages/Todo';
import Circles from './pages/Circles';
import Circle from './pages/Circle';
import Profile from './pages/Profile';
import { Avatar } from './components/Avatar';
import { ME, person, useStore } from './lib/store';

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/todo', label: 'To do' },
  { to: '/reports', label: 'Reports' },
  { to: '/agents', label: 'Agents' },
  { to: '/circles', label: 'Circles' },
];

/** The entrance speaks to everyone, so its threads carry no names. */
const THREADS = [
  { id: 'you', name: 'You', color: '#5ff5cf', beads: 3 },
  { id: 'friend', name: 'A friend', color: '#ff9fd6', beads: 3 },
  { id: 'team', name: 'Your team', color: '#ffd37a', beads: 4 },
];

/** Top right on every page: me. */
function MeLink() {
  const me = person(useStore(), ME);
  return (
    <NavLink to="/profile" className="me-link" aria-label="Your profile" title="Your profile">
      <Avatar person={me} />
    </NavLink>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const phase = usePhase();
  const inside = phase === 'ready' || phase === 'demo';
  const [entered, setEntered] = useState(() => sessionStorage.getItem('assa_entered') === '1');
  // The 3D scene belongs to the entrance only. It is unloaded once the camera has dived in.
  const [scene, setScene] = useState(!entered);

  // The opening film plays once per visit, over the stage it turns into.
  const [film, setFilm] = useState(
    () => !entered && sessionStorage.getItem('assa_film') !== '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [ready, setReady] = useState(false);
  const [handed, setHanded] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!entered) return;
    const t = setTimeout(() => setScene(false), 1500);
    return () => clearTimeout(t);
  }, [entered]);

  const endFilm = () => {
    sessionStorage.setItem('assa_film', '1');
    setFilm(false);
  };
  const go = (into: boolean) => {
    if (into) {
      sessionStorage.setItem('assa_entered', '1');
      endFilm();
    } else {
      sessionStorage.removeItem('assa_entered');
      setScene(true);
    }
    setEntered(into);
  };

  return (
    <>
      {scene && (
        <ArenaCanvas
          leaving={entered}
          hold={film && !handed}
          onReady={onReady}
          strands={THREADS}
        />
      )}
      {film && <FilmCanvas go={ready} onHandover={() => setHanded(true)} onEnd={endFilm} />}
      {entered ? (
        <div className="app">
          <Glitter />
          <header className="topbar">
            <button className="wordmark" onClick={() => go(false)} aria-label="Own, back to the entrance">
              <Mark /> Own
            </button>
            {inside && (
              <div className="topbar-side">
              <nav className="nav" aria-label="Main">
                {NAV.map((n) => (
                  <NavLink key={n.to} to={n.to} end={n.to === '/'} className="nav-link">
                    {n.label}
                  </NavLink>
                ))}
              </nav>
              <MeLink />
              </div>
            )}
          </header>
          {inside ? (
          <main className="page" key={pathname}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/todo" element={<Todo />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/agents" element={<Agents />} />
              <Route path="/circles" element={<Circles />} />
              <Route path="/circles/:id" element={<Circle />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          ) : (
            <Gate phase={phase} />
          )}
          <Toast />
        </div>
      ) : (
        <Entry
          film={film}
          onEnter={() => go(true)}
          onReplay={() => {
            sessionStorage.removeItem('assa_film');
            location.reload();
          }}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
