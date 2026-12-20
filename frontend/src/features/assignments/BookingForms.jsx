import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction } from '../../lib/useAsync';
import { fmtDate, fmtRange, fromLocalInput, hoursBetween, toLocalInput } from '../../lib/format';
import { Button, CheckList, Checkbox, Drawer, Field, Modal, Mono, Notice, RuleChip, RuleNotice } from '../../components/ui';

/**
 * Client-side preview of the BR05 checks using the specialist directory. The server re-runs
 * every check (with current data and concurrent-write protection) when the booking is sent.
 */
function previewChecks(p, { start, end, minExperienceYears, requiredCertification, ignoreBookingId }) {
  if (!p || !start || !end) return [];
  const a = new Date(start);
  const b = new Date(end);
  const checks = [];
  if (!(b > a)) return [{ check: 'period', passed: false, detail: 'The end must be after the start.' }];
  checks.push({ check: 'employment', passed: p.active, detail: p.active ? 'Currently engaged.' : 'HR lists the specialist as not engaged.' });
  const min = Number(minExperienceYears) || 0;
  checks.push({ check: 'experience', passed: p.experienceYears >= min, detail: `${p.experienceYears} years recorded; ${min} required.` });
  const certs = p.certifications.filter((c) => c.verified && (!requiredCertification || c.title === requiredCertification));
  const covering = certs.find((c) => new Date(c.validFrom) <= a && new Date(c.validUntil) >= b);
  const expiring = certs.find((c) => new Date(c.validFrom) <= a && new Date(c.validUntil) < b && new Date(c.validUntil) > a);
  checks.push({
    check: 'certification',
    passed: !!covering,
    detail: covering
      ? `${covering.title} valid until ${fmtDate(covering.validUntil)}, covering the whole booking.`
      : expiring
        ? `${expiring.title} expires ${fmtDate(expiring.validUntil)}, part-way through the booking.`
        : certs.length
          ? 'No verified certification is valid for this period.'
          : `No verified ${requiredCertification || 'certification'} on record.`,
  });
  const clash = p.commitments.find((c) => c.bookingId !== ignoreBookingId && new Date(c.startTime) < b && a < new Date(c.endTime));
  checks.push({
    check: 'availability',
    passed: !clash,
    detail: clash ? `Already committed ${fmtRange(clash.startTime, clash.endTime)} (${clash.project.label}).` : 'No overlapping commitments.',
  });
  return checks;
}

function Preview({ checks }) {
  if (!checks.length) return null;
  const ok = checks.every((c) => c.passed);
  return (
    <div className={`rounded-lg border p-3.5 ${ok ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40'}`}>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-[13px] font-medium text-neutral-800">
        {ok ? 'Looks eligible' : 'Likely to be refused'}
        <span className="font-normal text-neutral-500">· preview, the server checks again when you book</span>
        <RuleChip rule="BR05" compact />
      </p>
      <CheckList checks={checks} />
    </div>
  );
}

function SlotPresets({ value, onChange }) {
  const preset = (h1, h2) => {
    const base = value.startTime ? new Date(value.startTime) : new Date(Date.now() + 86400000);
    const a = new Date(base);
    a.setHours(h1, 0, 0, 0);
    const b = new Date(base);
    b.setHours(h2, 0, 0, 0);
    onChange({ startTime: toLocalInput(a), endTime: toLocalInput(b) });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-neutral-500">Quick slot:</span>
      <Button size="sm" variant="secondary" onClick={() => preset(9, 13)}>
        Morning 09–13
      </Button>
      <Button size="sm" variant="secondary" onClick={() => preset(13, 17)}>
        Afternoon 13–17
      </Button>
      <Button size="sm" variant="secondary" onClick={() => preset(8, 17)}>
        Full day
      </Button>
    </div>
  );
}

export function BookingDrawer({ open, onClose, specialists, onChanged }) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Book a specialist"
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="booking-form">
            Check & book
          </Button>
        </>
      }
    >
      {open && <BookingForm specialists={specialists} onChanged={onChanged} onClose={onClose} />}
    </Drawer>
  );
}

function BookingForm({ specialists, onChanged, onClose }) {
  const s = useSession();
  const toast = useToast();
  const tomorrow = new Date(Date.now() + 86400000);
  const at = (h) => {
    const d = new Date(tomorrow);
    d.setHours(h, 0, 0, 0);
    return toLocalInput(d);
  };
  const [form, setForm] = useState({
    specialistId: '',
    startTime: at(9),
    endTime: at(13),
    minExperienceYears: 5,
    requiredCertification: '',
    accepted: true,
    arrangements: '',
    notes: '',
  });
  const action = useAction();
  const certTitles = useMemo(() => [...new Set(specialists.flatMap((p) => p.certifications.map((c) => c.title)))].sort(), [specialists]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const selected = specialists.find((p) => p.personId === form.specialistId);
  const checks = previewChecks(selected, form);
  const hours = form.startTime && form.endTime ? hoursBetween(form.startTime, form.endTime) : 0;

  const submit = async (e) => {
    e.preventDefault();
    const d = await action.run(() =>
      api.createBooking({
        projectId: s.projectId,
        specialistId: form.specialistId,
        startTime: fromLocalInput(form.startTime),
        endTime: fromLocalInput(form.endTime),
        minExperienceYears: Number(form.minExperienceYears) || 0,
        requiredCertification: form.requiredCertification || null,
        clientAcceptedPersonId: form.accepted ? form.specialistId : null,
        dependentArrangements: form.arrangements
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
        notes: form.notes,
      })
    );
    // Refused bookings are stored as REJECTED for the record, so reload either way.
    onChanged();
    if (d) {
      toast.push(
        d.clientAcceptanceRequired ? `${d.booking.bookingId} holds the slot until the client accepts ${selected?.name}.` : `${d.booking.bookingId} is confirmed.`,
        { title: d.clientAcceptanceRequired ? 'Reserved, awaiting client acceptance' : 'Specialist booked', tone: d.clientAcceptanceRequired ? 'warning' : 'success' }
      );
      onClose();
    }
  };

  return (
    <form id="booking-form" onSubmit={submit} className="space-y-5">
      <Field label="Specialist">
        <select className="input" value={form.specialistId} onChange={set('specialistId')} required>
          <option value="">Choose…</option>
          {specialists.map((p) => (
            <option key={p.personId} value={p.personId}>
              {p.name} · {p.experienceYears} yrs{p.active ? '' : ' · inactive'}
            </option>
          ))}
        </select>
      </Field>
      <div className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start">
            <input type="datetime-local" className="input tnum" value={form.startTime} onChange={set('startTime')} required />
          </Field>
          <Field label="End" hint={hours > 0 ? `${hours} hours${hours < 8 ? ' · partial day' : ''}` : undefined}>
            <input type="datetime-local" className="input tnum" value={form.endTime} onChange={set('endTime')} required />
          </Field>
        </div>
        <SlotPresets value={form} onChange={(p) => setForm({ ...form, ...p })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Required certification">
          <select className="input" value={form.requiredCertification} onChange={set('requiredCertification')}>
            <option value="">Any verified certification</option>
            {certTitles.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Minimum experience (years)">
          <input type="number" min="0" inputMode="numeric" className="input tnum" value={form.minExperienceYears} onChange={set('minExperienceYears')} />
        </Field>
      </div>

      <Preview checks={checks} />

      <div className="rounded-lg border border-line px-3.5">
        <Checkbox
          checked={form.accepted}
          onChange={(v) => setForm({ ...form, accepted: v })}
          description="If not, the slot is held but the booking is not confirmed until you record the client's acceptance."
        >
          The client has accepted {selected ? selected.name : 'this specialist'}
        </Checkbox>
      </div>

      <Field label="Arrangements issued" optional hint="One per line, e.g. travel or site badge. They are flagged if the specialist is later replaced.">
        <textarea className="input" rows={2} value={form.arrangements} onChange={set('arrangements')} />
      </Field>
      <Field label="Notes" optional>
        <input className="input" value={form.notes} onChange={set('notes')} />
      </Field>
      <RuleNotice error={action.error} onClose={action.reset} />
    </form>
  );
}

export function ModifyModal({ open, booking, specialists, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    specialistId: booking.specialistId,
    startTime: toLocalInput(booking.startTime),
    endTime: toLocalInput(booking.endTime),
    accepted: false,
    reason: '',
  }));
  const action = useAction();
  const replacing = form.specialistId !== booking.specialistId;
  const selected = specialists.find((p) => p.personId === form.specialistId);
  const checks = previewChecks(selected, { ...form, requiredCertification: booking.requiredCertification, minExperienceYears: booking.minExperienceYears, ignoreBookingId: booking.bookingId });

  const submit = async () => {
    const d = await action.run(() =>
      api.modifyBooking(booking.bookingId, {
        specialistId: form.specialistId,
        startTime: fromLocalInput(form.startTime),
        endTime: fromLocalInput(form.endTime),
        clientAcceptedPersonId: form.accepted ? form.specialistId : null,
        reason: form.reason,
      })
    );
    if (d) {
      toast.push(
        [`${d.booking.bookingId} created${d.clientAcceptanceRequired ? `; ${booking.bookingId} stays in force until the client accepts.` : '.'}`, ...(d.warnings || [])].join(' '),
        { title: replacing ? 'Replacement requested' : 'Change requested', tone: d.warnings?.length ? 'warning' : 'success', duration: 8000 }
      );
      onDone();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Change or replace ${booking.specialistName}`}
      description="A new linked booking is created. The current one stays in force until the client accepts the change."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={action.busy} disabled={!form.reason.trim()}>
            {replacing ? 'Request replacement' : 'Request change'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Notice tone="info" icon={AlertTriangle}>
          Any change needs fresh client acceptance; earlier acceptance is never carried over. Travel and site arrangements on <Mono>{booking.bookingId}</Mono> will be
          flagged for re-issue. <RuleChip rule="BR06" compact />
        </Notice>
        <Field label="Specialist">
          <select className="input" value={form.specialistId} onChange={(e) => setForm({ ...form, specialistId: e.target.value })}>
            {specialists.map((p) => (
              <option key={p.personId} value={p.personId}>
                {p.name}
                {p.personId === booking.specialistId ? ' (current)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start">
            <input type="datetime-local" className="input tnum" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
          </Field>
          <Field label="End">
            <input type="datetime-local" className="input tnum" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
          </Field>
        </div>
        <Preview checks={checks} />
        <Field label="Reason">
          <input
            className="input"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder={replacing ? 'Why is the specialist being replaced?' : 'Why is the time changing?'}
          />
        </Field>
        <div className="rounded-lg border border-line px-3.5">
          <Checkbox checked={form.accepted} onChange={(v) => setForm({ ...form, accepted: v })}>
            The client has already accepted {selected?.name || 'this specialist'} for this change
          </Checkbox>
        </div>
        <RuleNotice error={action.error} onClose={action.reset} />
      </div>
    </Modal>
  );
}

export function ReasonModal({ open, kind, booking, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const action = useAction();
  const suspend = kind === 'suspend';
  const submit = async () => {
    const r = await action.run(() => (suspend ? api.suspendBooking(booking.bookingId, { reason }) : api.cancelBooking(booking.bookingId, { reason })));
    if (r) {
      toast.push(suspend ? 'Field work under this booking will be flagged until it is reinstated.' : `${booking.bookingId} was cancelled.`, {
        title: suspend ? 'Assignment suspended' : 'Booking cancelled',
      });
      setReason('');
      onDone();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={suspend ? `Suspend ${booking.specialistName}'s assignment` : `Cancel ${booking.bookingId}`}
      description={suspend ? 'Reinstating later re-checks certification.' : 'The booking is kept in the record as cancelled.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Back
          </Button>
          <Button variant={suspend ? 'caution' : 'danger'} onClick={submit} loading={action.busy} disabled={!reason.trim()}>
            {suspend ? 'Suspend' : 'Cancel booking'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Reason">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={suspend ? 'e.g. Certification under review' : 'e.g. Client postponed the shutdown'} />
        </Field>
        <RuleNotice error={action.error} onClose={action.reset} />
      </div>
    </Modal>
  );
}
