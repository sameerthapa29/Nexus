import { useMemo, useState } from 'react';
import { ChevronsUpDown, CloudOff, RefreshCw, ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX, Wifi, WifiOff } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { ROLE_LABELS, ROLE_ORDER, fmtTime } from '../lib/format';
import { useQueuedCount } from '../features/inspections/offlineStore';
import { Avatar, Button, Modal, Notice, RuleChip, Spinner, StatusPill, cx } from './ui';

export function SideNav({ tabs, current, onGo }) {
  const s = useSession();
  const queued = useQueuedCount(s.personId);
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto bg-[#11283d] md:flex">
      <a href="#/" className="flex items-center gap-2.5 px-5 py-7">
        <img src="/favicon.svg" alt="" className="h-7 w-7" />
        <div className="leading-tight">
          <div className="text-[15px] font-semibold text-white">Asterion Nexus</div>
          <div className="text-[11px] text-slate-300">Knowledge · Experts · Field</div>
        </div>
      </a>
      <nav className="flex-1 space-y-1.5 px-3" aria-label="Sections">
        {tabs.map((t) => {
          const active = current === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onGo(t.id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition',
                active ? 'bg-teal-300 text-slate-950' : 'text-slate-200 hover:bg-white/10'
              )}
            >
              <t.icon className={'h-[18px] w-[18px]'} aria-hidden="true" />
              <span className="flex-1 text-left">{t.label}</span>
              {t.id === 'field' && queued > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800 tnum">{queued}</span>}
            </button>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <OfflineToggle block />

      </div>
    </aside>
  );
}

export function BottomNav({ tabs, current, onGo }) {
  const s = useSession();
  const queued = useQueuedCount(s.personId);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur pb-safe md:hidden" aria-label="Sections">
      <div className="grid grid-cols-5">
        {tabs.map((t) => {
          const active = current === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onGo(t.id)}
              aria-current={active ? 'page' : undefined}
              className={cx('relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-[10px] min-[380px]:text-[11px] font-medium', active ? 'text-accent-700' : 'text-neutral-500')}
            >
              {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent-600" aria-hidden="true" />}
              <span className="relative">
                <t.icon className="h-[22px] w-[22px]" aria-hidden="true" />
                {t.id === 'field' && queued > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 min-w-[18px] rounded-full bg-amber-500 px-1 text-center text-[10px] font-semibold leading-[18px] text-white tnum">{queued}</span>
                )}
              </span>
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function OfflineToggle({ block = false, compact = false }) {
  const s = useSession();
  const label = s.offline ? (s.browserOnline ? 'Offline mode' : 'No connection') : 'Online';
  return (
    <button
      type="button"
      role="switch"
      aria-label="Online mode"
      aria-checked={!s.offline}
      onClick={() => s.toggleOffline(!s.offlineMode)}
      title={s.offline ? 'Working offline: captures are kept on this device. Tap to go online.' : 'Online. Tap to simulate working without connectivity.'}
      className={cx(
        'inline-flex min-h-[44px] items-center gap-2.5 rounded-full border text-[13px] font-medium transition md:min-h-[36px]',
        block ? 'w-full justify-between px-3' : compact ? 'px-2.5' : 'px-3',
        s.offline ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-line bg-white text-neutral-700 hover:border-neutral-300'
      )}
    >
      <span className="flex items-center gap-2">
        {s.offline ? <WifiOff className="h-4 w-4" aria-hidden="true" /> : <Wifi className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
        {!compact && label}
      </span>
      <span className={cx('relative h-5 w-9 rounded-full transition', s.offline ? 'bg-amber-400' : 'bg-emerald-500')} aria-hidden="true">
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', s.offline ? 'left-0.5' : 'left-[18px]')} />
      </span>
    </button>
  );
}

const ACCESS_ICON = { PERMITTED: ShieldCheck, DENIED: ShieldX, VERIFICATION_REQUIRED: ShieldAlert };

export function AccessPill({ className }) {
  const s = useSession();
  if (!s.personId || !s.projectId) return null;
  if (s.accessLoading && !s.access) {
    return (
      <span className={cx('inline-flex items-center gap-1.5 text-xs text-neutral-500', className)}>
        <Spinner className="h-3.5 w-3.5" /> Checking access
      </span>
    );
  }
  if (!s.access) return <StatusPill status={null} />;
  return (
    <span className={cx('inline-flex items-center gap-1.5', className)} title={`BR01 access check · ${fmtTime(s.access.checkedAt)}${s.offline ? ' (last known, offline)' : ''}`}>
      <StatusPill status={s.access.accessStatus} />
    </span>
  );
}

function PersonSelect({ id, className }) {
  const s = useSession();
  const grouped = useMemo(() => {
    const map = new Map(ROLE_ORDER.map((r) => [r, []]));
    for (const p of s.persons) {
      if (!map.has(p.role)) map.set(p.role, []);
      map.get(p.role).push(p);
    }
    return [...map.entries()].filter(([, people]) => people.length);
  }, [s.persons]);
  return (
    <select id={id} className={cx('input pr-8', className)} value={s.personId} onChange={(e) => s.setPersonId(e.target.value)}>
      <option value="">Choose a person…</option>
      {grouped.map(([role, people]) => (
        <optgroup key={role} label={ROLE_LABELS[role] || role}>
          {people.map((p) => (
            <option key={p.personId} value={p.personId}>
              {p.name} · {p.organisationName}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

const ACCESS_SUFFIX = { DENIED: ' · denied', VERIFICATION_REQUIRED: ' · needs verification' };

function ProjectSelect({ id, className }) {
  const s = useSession();
  return (
    <select id={id} className={cx('input pr-8', className)} value={s.projectId} onChange={(e) => s.setProjectId(e.target.value)} disabled={!s.personId || !s.projects.length}>
      {!s.projects.length && <option value="">{s.personId ? 'No project memberships' : 'Choose a person first'}</option>}
      {s.projects.map((p) => (
        <option key={p.projectId} value={p.projectId}>
          {p.projectId} · {p.name}
          {ACCESS_SUFFIX[p.accessStatus] || ''}
        </option>
      ))}
    </select>
  );
}

/** Desktop context bar: who you are acting as, which project, and live BR01 status. */
export function ContextBar() {
  const s = useSession();
  return (
    <header className="sticky top-0 z-20 hidden border-b border-line bg-page/90 backdrop-blur md:block">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {s.person ? <Avatar name={s.person.name} size="sm" /> : <span className="h-7 w-7 rounded-full bg-neutral-200" />}
          <label className="sr-only" htmlFor="ctx-person">
            Acting as
          </label>
          <PersonSelect id="ctx-person" className="max-w-[300px] !min-h-[36px] bg-white" />
          <span className="text-neutral-300" aria-hidden="true">
            /
          </span>
          <label className="sr-only" htmlFor="ctx-project">
            Project
          </label>
          <ProjectSelect id="ctx-project" className="max-w-[340px] !min-h-[36px] bg-white" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {s.person && <span className="hidden text-[13px] text-neutral-500 lg:inline">{ROLE_LABELS[s.person.role]}</span>}
          <AccessPill />
          {s.personId && s.projectId && !s.offline && (
            <button type="button" onClick={s.recheckAccess} className="rounded-md p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700" title="Re-check access (BR01)" aria-label="Re-check access">
              <RefreshCw className={cx('h-4 w-4', s.accessLoading && 'animate-spin')} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

/** Phone header: brand, a single tappable context summary, and the offline switch. */
export function MobileHeader() {
  const s = useSession();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur md:hidden">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 text-left active:bg-neutral-100">
          {s.person ? <Avatar name={s.person.name} /> : <img src="/favicon.svg" alt="" className="h-9 w-9" />}
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-semibold text-neutral-900">{s.person ? s.person.name : 'Choose who you are'}</span>
            <span className="flex items-center gap-1.5 truncate text-xs text-neutral-500">
              {s.person ? `${ROLE_LABELS[s.person.role]}${s.projectId ? ` · ${s.projectId}` : ''}` : 'Tap to pick a person and project'}
            </span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" />
        </button>
        <OfflineToggle compact />
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Working context" description="Identity is simulated. Every request is still checked against BR01.">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="m-person">
              Acting as
            </label>
            <PersonSelect id="m-person" />
          </div>
          <div>
            <label className="label" htmlFor="m-project">
              Project
            </label>
            <ProjectSelect id="m-project" />
          </div>
          {s.projectId && (
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2.5">
              <span className="text-sm text-neutral-600">Access to {s.projectId}</span>
              <AccessPill />
            </div>
          )}
          <OfflineToggle block />
          <Button className="w-full" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </Modal>
    </header>
  );
}

/** Explains, in plain language, why access is not current, and the offline state. */
export function StatusBanners({ onGo }) {
  const s = useSession();
  const queued = useQueuedCount(s.personId);
  const a = s.access;
  const items = [];

  if (s.personsError && !s.persons.length) {
    items.push(
      <Notice
        key="api"
        tone="offline"
        title="Can't reach the Nexus server"
        aside={
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={s.refresh}>
            Retry
          </Button>
        }
      >
        {s.personsError.message}
      </Notice>
    );
  }

  if (s.offline) {
    items.push(
      <Notice key="off" tone="warning" icon={CloudOff} title={s.browserOnline ? 'Offline mode is on' : 'This device has no connection'}>
        Signed inspections are saved on this device with their own submission ID and sync when you go back online.
        {queued > 0 && (
          <>
            {' '}
            <strong className="tnum">{queued}</strong> waiting to sync.
          </>
        )}{' '}
        Other screens show the last known state.
      </Notice>
    );
  }

  if (a && a.accessStatus !== 'PERMITTED') {
    const Icon = ACCESS_ICON[a.accessStatus] || ShieldQuestion;
    const denied = a.accessStatus === 'DENIED';
    items.push(
      <Notice
        key="access"
        tone={denied ? 'danger' : 'warning'}
        icon={Icon}
        title={denied ? `You don't have access to ${s.projectId}` : `Your access to ${s.projectId} needs verification`}
        aside={
          <span className="hidden shrink-0 sm:block">
            <RuleChip rule="BR01" />
          </span>
        }
      >
        <ul className="list-disc space-y-0.5 pl-5">
          {a.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="mt-1.5 text-[13px] opacity-80">
          {denied
            ? 'Project content, bookings and records stay hidden. A Project Lead can check your membership and client authorisation.'
            : 'Corporate sources disagree, so nothing is shown until a Project Lead confirms your authority.'}{' '}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => onGo('access')}>
            See access details
          </button>
        </p>
      </Notice>
    );
  }

  if (!items.length) return null;
  return <div className="mx-auto max-w-6xl space-y-2 px-4 pt-4 md:px-6">{items}</div>;
}
