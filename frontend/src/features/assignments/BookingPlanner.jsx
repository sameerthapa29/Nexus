import { useState } from 'react';
import { Award, CalendarClock, CalendarX2, CheckCircle2, CircleSlash, CloudOff, Lock, Pause, Play, Plus, Replace, Users } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction, useAsync } from '../../lib/useAsync';
import { daysUntil, fmtDate, fmtDateTime, fmtRange } from '../../lib/format';
import { Avatar, Button, Card, Empty, Gate, Mono, PageHeader, Pill, RuleNotice, Segmented, Skeleton, StatusPill, cx } from '../../components/ui';
import { BookingDrawer, ModifyModal, ReasonModal } from './BookingForms';

const ACTIVE = ['CONFIRMED', 'PENDING_REAPPROVAL', 'SUSPENDED'];
const ATTENTION = ['PENDING_REAPPROVAL', 'SUSPENDED'];

export default function BookingPlanner() {
  const s = useSession();
  const enabled = !!s.projectId && s.permitted && !s.offline;
  const bookings = useAsync(() => api.bookings(s.projectId), [s.projectId], enabled);
  const specialists = useAsync(() => api.specialists(), [], !s.offline);
  const [view, setView] = useState('upcoming');
  const [creating, setCreating] = useState(false);
  const isLead = s.role === 'PROJECT_LEAD';

  if (s.offline)
    return (
      <Gate icon={CloudOff} title="Bookings need a live connection">
        Availability and certification must be checked against current records, so bookings are not available offline.
      </Gate>
    );
  if (!s.projectId) return <Gate icon={CalendarClock} title="Choose a project">Select a project in the context bar to plan specialist assignments.</Gate>;
  if (!s.permitted)
    return (
      <Gate title={`Bookings for ${s.projectId} are hidden`}>
        Your access to this project is not current, so its bookings and specialists' commitments are not shown.
      </Gate>
    );

  const list = bookings.data?.bookings || [];
  const now = Date.now();
  const upcoming = list.filter((b) => ACTIVE.includes(b.status) && new Date(b.endTime).getTime() > now - 86400000);
  const attention = list.filter((b) => ATTENTION.includes(b.status));
  const shown = view === 'upcoming' ? upcoming : view === 'attention' ? attention : [...list].reverse();
  const specialistList = specialists.data?.specialists || [];

  return (
    <div>
      <PageHeader
        title="Specialists"
        description={`Bookings for ${s.project?.name || s.projectId}. Each is checked for experience, certification across the whole slot, availability and client acceptance.`}
        rules={['BR05', 'BR06']}
        actions={
          isLead && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              Book specialist
            </Button>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <div className="space-y-4">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'upcoming', label: 'Current & upcoming', count: upcoming.length },
              { value: 'attention', label: 'Needs attention', count: attention.length },
              { value: 'all', label: 'All', count: list.length },
            ]}
          />
          <RuleNotice error={bookings.error} />
          {bookings.loading && !bookings.data ? (
            <Skeleton rows={3} />
          ) : !shown.length ? (
            <Empty icon={CalendarClock} title={view === 'attention' ? 'Nothing needs attention' : 'No bookings in this view'}>
              {isLead && view !== 'attention' ? 'Book a specialist to reserve a slot.' : null}
            </Empty>
          ) : (
            <div className="space-y-3">
              {shown.map((b) => (
                <BookingCard key={b.bookingId} booking={b} specialists={specialistList} isLead={isLead} onChanged={bookings.reload} />
              ))}
            </div>
          )}
        </div>
        <SpecialistsPanel data={specialists} />
      </div>

      <BookingDrawer
        open={creating}
        onClose={() => setCreating(false)}
        specialists={specialistList}
        onChanged={() => {
          bookings.reload();
          specialists.reload();
        }}
      />
    </div>
  );
}

/** A 24-hour strip showing where the booked window sits in the day (partial-day slots). */
function SlotBar({ start, end }) {
  const a = new Date(start);
  const b = new Date(end);
  const sameDay = a.toDateString() === b.toDateString();
  if (!sameDay) {
    const days = Math.max(1, Math.round((b - a) / 86400000));
    return <span className="text-xs text-neutral-500 tnum">{days} day{days > 1 ? 's' : ''}</span>;
  }
  const pct = (d) => ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100;
  return (
    <div className="w-full max-w-[220px]" aria-hidden="true">
      <div className="relative h-1.5 rounded-full bg-neutral-100">
        <span className="absolute inset-y-0 rounded-full bg-accent-500" style={{ left: `${pct(a)}%`, width: `${Math.max(1.5, pct(b) - pct(a))}%` }} />
        {[25, 50, 75].map((p) => (
          <span key={p} className="absolute -top-0.5 h-2.5 w-px bg-white" style={{ left: `${p}%` }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-neutral-400">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </div>
  );
}

function BookingCard({ booking: b, specialists, isLead, onChanged }) {
  const s = useSession();
  const toast = useToast();
  const [modal, setModal] = useState(null); // modify | suspend | cancel
  const action = useAction();
  const specialist = specialists.find((p) => p.personId === b.specialistId);
  const muted = ['CANCELLED', 'REJECTED'].includes(b.status);

  const accept = async () => {
    const r = await action.run(() => api.clientAcceptance(b.bookingId, { acceptedPersonId: b.specialistId }));
    if (r) {
      toast.push(`${r.booking.bookingId} is confirmed${r.replaced ? `. ${r.replaced.bookingId} was cancelled and its arrangements flagged.` : '.'}`, { title: 'Client acceptance recorded' });
      onChanged();
    }
  };
  const reinstate = async () => {
    const r = await action.run(() => api.reinstateBooking(b.bookingId));
    if (r) {
      toast.push('Certification re-checked; the assignment is active again.', { title: 'Reinstated' });
      onChanged();
    }
  };

  return (
    <article className={cx('rounded-xl border border-line bg-white shadow-card', muted && 'opacity-75')}>
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 gap-3">
          <Avatar name={b.specialistName} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-neutral-900">{b.specialistName}</span>
              {specialist && <span className="text-xs text-neutral-500 tnum">{specialist.experienceYears} yrs experience</span>}
              {s.role === 'FIELD_ENGINEER' && b.specialistId === s.personId && <Pill tone="accent">You</Pill>}
            </div>
            <p className="mt-0.5 text-sm text-neutral-700 tnum">{fmtRange(b.startTime, b.endTime)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <SlotBar start={b.startTime} end={b.endTime} />
              {b.partialDay && (
                <Pill tone="info">
                  Partial day · <span className="tnum">{b.durationHours} h</span>
                </Pill>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5 sm:flex-col sm:items-end">
          <StatusPill status={b.status} />
          <Mono className="text-[11px] text-neutral-400">{b.bookingId}</Mono>
        </div>
      </div>

      <dl className="grid gap-px border-t border-line bg-line sm:grid-cols-2">
        <div className="bg-white px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-neutral-500">
            <Award className="h-3.5 w-3.5" aria-hidden="true" /> Certification
          </dt>
          <dd className="mt-1 text-sm">
            {b.certification ? (
              <>
                <span className="text-neutral-900">{b.certification.title}</span>
                <span className="block text-xs text-neutral-500">
                  valid until <time className="tnum">{fmtDate(b.certification.validUntil)}</time>
                </span>
                <span className="mt-1 block">
                  {b.certificationValidThroughout ? (
                    <Pill tone="success" icon={CheckCircle2}>
                      Covers the whole booking
                    </Pill>
                  ) : (
                    <Pill tone="danger">Expires before the booking ends</Pill>
                  )}
                </span>
              </>
            ) : (
              <Pill tone="danger">No verified certification</Pill>
            )}
          </dd>
        </div>
        <div className="bg-white px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-neutral-500">
            <Users className="h-3.5 w-3.5" aria-hidden="true" /> Client acceptance
          </dt>
          <dd className="mt-1 text-sm">
            {b.clientAccepted ? (
              <>
                <Pill tone="success" icon={CheckCircle2}>
                  Accepted
                </Pill>
                <span className="mt-1 block text-xs text-neutral-500 tnum">{fmtDateTime(b.clientAcceptedAt)}</span>
              </>
            ) : (
              <>
                <Pill tone="warning">Awaiting acceptance</Pill>
                <span className="mt-1 block text-xs text-neutral-500">Acceptance is person-specific and never carried over.</span>
              </>
            )}
          </dd>
        </div>
      </dl>

      {(b.replacesBookingId || b.rejectionReason || b.suspensionReason || b.notes || b.dependentArrangements?.length > 0) && (
        <div className="space-y-1.5 border-t border-line px-4 py-3 text-[13px] text-neutral-600">
          {b.replacesBookingId && (
            <p>
              Replaces <Mono>{b.replacesBookingId}</Mono>, which stays in force until the client accepts this one.
            </p>
          )}
          {b.rejectionReason && <p className="text-rose-700">Refused: {b.rejectionReason}</p>}
          {b.status === 'SUSPENDED' && (
            <p className="text-amber-800">
              Suspended {fmtDateTime(b.suspendedAt)}: {b.suspensionReason}
            </p>
          )}
          {b.dependentArrangements?.length > 0 && <p>Arrangements issued on this booking: {b.dependentArrangements.join(' · ')}</p>}
          {b.notes && <p>{b.notes}</p>}
        </div>
      )}

      {action.error && (
        <div className="border-t border-line px-4 py-3">
          <RuleNotice error={action.error} onClose={action.reset} />
        </div>
      )}

      {isLead && ACTIVE.includes(b.status) && (
        <div className="flex flex-wrap gap-2 border-t border-line bg-neutral-50/60 px-4 py-3">
          {b.status === 'PENDING_REAPPROVAL' && (
            <Button size="sm" icon={CheckCircle2} loading={action.busy} onClick={accept}>
              Client accepted {b.specialistName.split(' ')[0]}
            </Button>
          )}
          {b.status !== 'SUSPENDED' && (
            <Button size="sm" variant="secondary" icon={Replace} onClick={() => setModal('modify')}>
              Change or replace
            </Button>
          )}
          {b.status === 'CONFIRMED' && (
            <Button size="sm" variant="secondary" icon={Pause} onClick={() => setModal('suspend')}>
              Suspend
            </Button>
          )}
          {b.status === 'SUSPENDED' && (
            <Button size="sm" variant="secondary" icon={Play} loading={action.busy} onClick={reinstate}>
              Reinstate
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={CalendarX2} onClick={() => setModal('cancel')}>
            Cancel booking
          </Button>
        </div>
      )}

      <ModifyModal
        open={modal === 'modify'}
        booking={b}
        specialists={specialists}
        onClose={() => setModal(null)}
        onDone={() => {
          setModal(null);
          onChanged();
        }}
      />
      <ReasonModal
        open={modal === 'suspend' || modal === 'cancel'}
        kind={modal}
        booking={b}
        onClose={() => setModal(null)}
        onDone={() => {
          setModal(null);
          onChanged();
        }}
      />
    </article>
  );
}

function SpecialistsPanel({ data }) {
  const list = data.data?.specialists || [];
  return (
    <Card title="Specialists" description="Certification expiry and upcoming commitments. Restricted projects are masked." as="aside" className="h-fit" bodyClassName="p-0">
      {data.loading && !data.data && (
        <div className="p-5">
          <Skeleton rows={3} />
        </div>
      )}
      <RuleNotice error={data.error} className="m-5" />
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.personId} className="px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <Avatar name={p.name} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">{p.name}</span>
              <span className="text-xs text-neutral-500 tnum">{p.experienceYears} yrs</span>
              {!p.active && <Pill tone="danger" icon={CircleSlash}>Inactive</Pill>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {p.certifications.map((c) => {
                const left = daysUntil(c.validUntil);
                const tone = !c.verified ? 'neutral' : left < 0 ? 'danger' : left < 30 ? 'warning' : 'success';
                return (
                  <Pill key={c.certificationId} tone={tone} title={`${c.title}: ${fmtDate(c.validFrom)} → ${fmtDate(c.validUntil)}${c.verified ? '' : ' (unverified)'}`}>
                    {c.title} · {!c.verified ? 'unverified' : left < 0 ? 'expired' : <span className="tnum">{left} days left</span>}
                  </Pill>
                );
              })}
            </div>
            {p.commitments.length > 0 && (
              <ul className="mt-2 space-y-1">
                {p.commitments.map((c, i) => (
                  <li key={c.bookingId || i} className="text-xs leading-snug text-neutral-500">
                    <span className="block text-neutral-700 tnum">{fmtRange(c.startTime, c.endTime)}</span>
                    <span className="flex items-center gap-1 truncate">
                      {c.project.masked && <Lock className="h-3 w-3 shrink-0" aria-label="Restricted project" />}
                      {c.project.label}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
