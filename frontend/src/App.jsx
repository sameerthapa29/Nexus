import { useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarClock, ClipboardCheck, ScrollText, ShieldCheck } from 'lucide-react';
import { SessionProvider, useSession } from './context/SessionContext';
import { ToastProvider } from './components/Toast';
import { BottomNav, ContextBar, MobileHeader, SideNav, StatusBanners } from './components/AppShell';
import { Avatar, Loading, Notice } from './components/ui';
import { ROLE_LABELS, ROLE_ORDER } from './lib/format';
import AccessCentre from './features/access/AccessCentre';
import KnowledgeHub from './features/knowledge/KnowledgeHub';
import BookingPlanner from './features/assignments/BookingPlanner';
import InspectionWorkspace from './features/inspections/InspectionWorkspace';
import EvidenceCentre from './features/evidence/EvidenceCentre';

const TABS = [
  { id: 'access', label: 'Access', icon: ShieldCheck, component: AccessCentre },
  { id: 'knowledge', label: 'Knowledge', icon: BookOpen, component: KnowledgeHub },
  { id: 'bookings', label: 'Specialists', icon: CalendarClock, component: BookingPlanner },
  { id: 'field', label: 'Field', icon: ClipboardCheck, component: InspectionWorkspace },
  { id: 'evidence', label: 'Evidence', icon: ScrollText, component: EvidenceCentre },
];

const DEFAULT_TAB = {
  PROJECT_USER: 'access',
  PROJECT_LEAD: 'bookings',
  KNOWLEDGE_AUTHOR: 'knowledge',
  KNOWLEDGE_REVIEWER: 'knowledge',
  KNOWLEDGE_STEWARD: 'knowledge',
  FIELD_ENGINEER: 'field',
  DIRECTOR: 'evidence',
};

const parseHash = () => window.location.hash.replace(/^#\/?/, '').split('?')[0];

function useHashTab() {
  const [tab, setTab] = useState(parseHash());
  useEffect(() => {
    const onHash = () => setTab(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (id) => {
    if (parseHash() === id) return;
    window.location.hash = `#/${id}`;
    window.scrollTo({ top: 0 });
  };
  return [TABS.some((t) => t.id === tab) ? tab : null, go];
}

function Shell() {
  const s = useSession();
  const [hashTab, go] = useHashTab();
  const tab = hashTab || DEFAULT_TAB[s.role] || 'knowledge';
  const Current = TABS.find((t) => t.id === tab).component;

  const lastPerson = useRef(s.personId);
  useEffect(() => {
    if (lastPerson.current === s.personId) return;
    lastPerson.current = s.personId;
    if (s.role) go(DEFAULT_TAB[s.role] || 'knowledge');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.personId, s.role]);

  if (!s.personId) return <Welcome />;

  return (
    <div className="min-h-screen pb-24 md:pb-10 md:pl-60">
      <SideNav tabs={TABS} current={tab} onGo={go} />
      <MobileHeader />
      <ContextBar />
      <StatusBanners onGo={go} />
      <main className="mx-auto max-w-6xl px-4 py-5 md:px-6 md:py-7">
        <Current key={`${s.personId}-${s.projectId}-${s.refreshKey}`} onGo={go} />
      </main>
      <BottomNav tabs={TABS} current={tab} onGo={go} />
    </div>
  );
}

function Welcome() {
  const s = useSession();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const matches = s.persons.filter(p =>
    (!filter || p.role === filter) &&
    [p.name, p.organisationName, ROLE_LABELS[p.role], p.personId]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase())
  );
  const roles = ROLE_ORDER.filter(role => s.persons.some(p => p.role === role));
  const byRole = roles.map(role => [role, matches.filter(p => p.role === role)]).filter(([, list]) => list.length);
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <header className="border-b border-line pb-5">
        <div className="flex items-center gap-3 font-semibold">
          <img src="/favicon.svg" alt="" className="h-8 w-8" /> Asterion Nexus
          <span className="ml-auto text-sm font-normal text-neutral-600">Demo accounts</span>
        </div>
        <h1 className="mt-7 text-2xl font-semibold">Staff directory</h1>
        <p className="mt-1 text-sm text-neutral-600">Choose a person to see their projects and permissions.</p>
      </header>
      {s.offline && <button className="mt-4 underline" onClick={() => s.toggleOffline(false)} disabled={!s.browserOnline}>{s.browserOnline ? 'Go online' : 'Reconnect to refresh profiles'}</button>}
      {s.personsError && <Notice tone="offline" title="Directory unavailable"><button className="underline" onClick={s.refresh}>Retry connection</button></Notice>}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input type="search" className="input" aria-label="Search profiles" placeholder="Name, organisation or staff ID" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Filter by role" className="input sm:!w-56" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All roles</option>
          {roles.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
        </select>
      </div>
      <p className="my-4 text-sm text-neutral-600" role="status">
        {matches.length} of {s.persons.length} profiles
        {(filter || query) && <button className="ml-4 font-medium text-accent-700 underline" onClick={() => { setFilter(''); setQuery(''); }}>Clear filters</button>}
      </p>
      {!s.persons.length && !s.personsError && !s.offline && (s.directoryLoaded ? <Notice title="No profiles yet">Start the demo with npm start from the project folder.</Notice> : <Loading label="Loading profiles..." />)}
      {!matches.length && !!s.persons.length && <p>No matching profiles. Try a different name or role.</p>}
      <div className="space-y-7">
        {byRole.map(([role, people]) => (
          <section key={role}>
            <h2 className="eyebrow mb-2.5">{ROLE_LABELS[role]}</h2>
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
              {people.map((p) => (
                <button
                  key={p.personId}
                  type="button"
                  onClick={() => s.setPersonId(p.personId)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-teal-50 focus-visible:outline-offset-[-3px]"
                >
                  <Avatar name={p.name} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-neutral-900">{p.name}</span>
                    <span className="block truncate text-xs text-neutral-500">
                      {p.organisationName}
                      {p.organisationType === 'PARTNER' ? ' · partner' : ''}
                    </span>
                  </span>
                  <span className="ml-auto font-mono text-xs text-neutral-500">{p.personId}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </SessionProvider>
  );
}
