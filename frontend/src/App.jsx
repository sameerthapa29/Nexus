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

  // Switching person lands on the screen that role uses most; a deep link on first load wins.
  const lastPerson = useRef(s.personId);
  useEffect(() => {
    if (lastPerson.current === s.personId) return;
    lastPerson.current = s.personId;
    if (s.role) go(DEFAULT_TAB[s.role] || 'knowledge');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.personId, s.role]);

  return (
    <div className="min-h-screen pb-24 md:pb-10 md:pl-60">
      <SideNav tabs={TABS} current={tab} onGo={go} />
      <MobileHeader />
      <ContextBar />
      <StatusBanners onGo={go} />
      <main className="mx-auto max-w-6xl px-4 py-5 md:px-6 md:py-7">
        {s.personId ? <Current key={`${s.personId}-${s.projectId}-${s.refreshKey}`} onGo={go} /> : <Welcome />}
      </main>
      <BottomNav tabs={TABS} current={tab} onGo={go} />
    </div>
  );
}

const SUGGESTED = {
  'P-1002': 'Plan bookings, resolve the disputed K-12 inspection',
  'P-1001': 'Capture offline, sign, sync and resend',
  'P-1007': 'Protected region-level metrics',
  'P-1006': 'Approval refused: conflict of interest',
  'P-1003': 'Second approval releases v4',
  'P-1011': 'Replacement awaiting fresh client acceptance',
  'P-1004': 'Derive a variant around restricted sections',
  'P-1010': 'Access needs verification (HR conflict)',
  'P-1009': 'Denied: not on the client list',
};

function Welcome() {
  const s = useSession();
  if (!s.persons.length) {
    return s.personsError ? (
      <Notice tone="offline" title="The directory could not be loaded">
        Start the backend (<span className="mono">npm run dev</span> in <span className="mono">backend/</span>) and check <span className="mono">VITE_API_BASE_URL</span>.
      </Notice>
    ) : (
      <Loading label="Loading people…" />
    );
  }
  const byRole = ROLE_ORDER.map((role) => [role, s.persons.filter((p) => p.role === role)]).filter(([, list]) => list.length);
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8">
        <img src="/favicon.svg" alt="" className="mb-4 h-10 w-10" />
        <h1 className="text-2xl font-semibold">Who are you working as today?</h1>
        <p className="mt-1.5 max-w-xl text-sm text-neutral-500">
          Identity is simulated for this release. Pick a person to see Nexus exactly as their role and project access allow. Every request is checked against the
          business rules on the server.
        </p>
      </div>
      <div className="space-y-7">
        {byRole.map(([role, people]) => (
          <section key={role}>
            <h2 className="eyebrow mb-2.5">{ROLE_LABELS[role]}</h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((p) => (
                <button
                  key={p.personId}
                  type="button"
                  onClick={() => s.setPersonId(p.personId)}
                  className="flex min-h-[64px] items-start gap-3 rounded-xl border border-line bg-white p-3.5 text-left shadow-card transition hover:border-accent-300 hover:shadow-pop focus:outline-none focus-visible:ring-4 focus-visible:ring-accent-500/20"
                >
                  <Avatar name={p.name} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-neutral-900">{p.name}</span>
                    <span className="block truncate text-xs text-neutral-500">
                      {p.organisationName}
                      {p.organisationType === 'PARTNER' ? ' · partner' : ''}
                    </span>
                    {SUGGESTED[p.personId] && <span className="mt-1 block text-xs text-accent-700">{SUGGESTED[p.personId]}</span>}
                  </span>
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
