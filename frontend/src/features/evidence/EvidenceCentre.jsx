import { useState } from 'react';
import { BarChart3, CloudOff, FileSearch, Gavel, History, Plus, ScrollText, Search } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction, useAsync } from '../../lib/useAsync';
import { fmtDateTime, fromLocalInput, toLocalInput } from '../../lib/format';
import { Button, Card, Checkbox, Drawer, Empty, Field, Gate, Mono, Notice, PageHeader, Pill, RuleChip, RuleNotice, Segmented, Skeleton, cx } from '../../components/ui';
import DossierView, { EventList } from './DossierView';
import MetricsView from './MetricsView';

const ACTIONS = [
  'ACCESS_DENIED',
  'ACCESS_VERIFICATION_REQUIRED',
  'ACCESS_VERIFIED',
  'CORPORATE_FEED_RECEIVED',
  'BOOKING_CONFIRMED',
  'BOOKING_REJECTED',
  'SPECIALIST_REPLACEMENT_REQUESTED',
  'CLIENT_ACCEPTANCE_RECORDED',
  'ASSIGNMENT_SUSPENDED',
  'INSPECTION_ACCEPTED',
  'INSPECTION_REVIEW_REQUIRED',
  'INSPECTION_DUPLICATE_SUBMISSION',
  'INSPECTION_CONFLICT_RESOLVED',
  'PROJECT_DECISION_RECORDED',
  'TEMPORARY_EXCEPTION_AUTHORISED',
  'EVIDENCE_VIEWED',
];

export default function EvidenceCentre() {
  const s = useSession();
  const isDirector = s.role === 'DIRECTOR';
  const canAudit = ['PROJECT_LEAD', 'KNOWLEDGE_STEWARD'].includes(s.role);
  const tabs = [
    ...(isDirector ? [{ value: 'metrics', label: 'Director metrics', icon: BarChart3 }] : []),
    { value: 'decisions', label: 'Decisions', icon: Gavel },
    ...(canAudit ? [{ value: 'audit', label: 'Audit trail', icon: History }] : []),
    { value: 'dossier', label: 'Inspection dossier', icon: FileSearch },
  ];
  const [tab, setTab] = useState(tabs[0].value);

  if (s.offline)
    return (
      <Gate icon={CloudOff} title="Evidence is served live">
        It always reflects current authority, so it is not cached on the device. Reconnect to view it.
      </Gate>
    );

  return (
    <div>
      <PageHeader
        title="Evidence"
        description="Time-stamped decisions, the append-only audit trail and what was known at any moment. Nothing here can be edited or back-dated."
        rules={['BR09']}
      />
      <Segmented className="mb-5" value={tab} onChange={setTab} options={tabs} />
      {tab === 'metrics' && <MetricsView />}
      {tab === 'decisions' && <Decisions />}
      {tab === 'audit' && <AuditTrail />}
      {tab === 'dossier' && <DossierLookup />}
    </div>
  );
}

function useProjectGate() {
  const s = useSession();
  if (!s.projectId) return <Gate icon={ScrollText} title="Choose a project">Decisions and audit events belong to a project.</Gate>;
  if (!s.permitted) return <Gate title={`Evidence for ${s.projectId} is hidden`}>Your access to this project is not current.</Gate>;
  return null;
}

function Decisions() {
  const s = useSession();
  const [asOf, setAsOf] = useState('');
  const [creating, setCreating] = useState(false);
  const list = useAsync(() => api.decisions(s.projectId, fromLocalInput(asOf)), [s.projectId, asOf], !!s.projectId && s.permitted);
  const gate = useProjectGate();
  if (gate) return gate;
  const decisions = list.data?.decisions || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Field label="Show what was in force at" hint="Leave empty for now." className="sm:w-72">
          <input type="datetime-local" className="input tnum" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </Field>
        {s.role === 'PROJECT_LEAD' && (
          <Button icon={Plus} onClick={() => setCreating(true)}>
            Record decision
          </Button>
        )}
      </div>
      <RuleNotice error={list.error} />
      {list.loading && !list.data ? (
        <Skeleton rows={3} />
      ) : !decisions.length ? (
        <Empty icon={Gavel} title={asOf ? 'No decisions recorded by then' : 'No decisions recorded yet'}>
          {s.role === 'PROJECT_LEAD' ? 'Record a decision or temporary exception when the project departs from approved guidance.' : 'Only an authorised Project Lead records decisions.'}
        </Empty>
      ) : (
        <ul className="space-y-3">
          {decisions.map((d) => (
            <li key={d.decisionId} className={cx('rounded-xl border bg-white p-4 shadow-card', d.inForce ? 'border-line' : 'border-line opacity-70')}>
              <div className="flex flex-wrap items-center gap-2">
                <Mono className="font-medium text-neutral-900">{d.decisionId}</Mono>
                {d.inForce ? <Pill tone="success" dot>In force</Pill> : <Pill tone="neutral" dot>Not in force</Pill>}
                {d.isTemporaryException && <Pill tone="warning">Temporary exception</Pill>}
                {d.guidanceVersionId && (
                  <Pill tone="neutral">
                    <Mono>{d.guidanceVersionId}</Mono> · {String(d.guidanceStatusAtDecision || '').toLowerCase().replace(/_/g, ' ')} at the time
                  </Pill>
                )}
              </div>
              <p className="mt-2 text-sm text-neutral-900">{d.summary}</p>
              <p className="mt-0.5 text-[13px] text-neutral-500">Scope: {d.scope}</p>
              {d.justification && <p className="mt-2 text-[13px] text-neutral-700">Justification: {d.justification}</p>}
              <p className="mt-2 text-xs text-neutral-500 tnum">
                {s.personName(d.authorisedBy)} · effective {fmtDateTime(d.effectiveAt)}
                {d.expiresAt ? ` · expires ${fmtDateTime(d.expiresAt)}` : ''} · recorded {fmtDateTime(d.recordedAt)}
                {d.supersedesDecisionId ? ` · supersedes ${d.supersedesDecisionId}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      <DecisionDrawer open={creating} onClose={() => setCreating(false)} decisions={decisions} onDone={list.reload} />
    </div>
  );
}

function DecisionDrawer({ open, onClose, decisions, onDone }) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Record a decision"
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="decision-form">
            Record, effective now
          </Button>
        </>
      }
    >
      {open && <DecisionForm decisions={decisions} onDone={onDone} onClose={onClose} />}
    </Drawer>
  );
}

function DecisionForm({ decisions, onDone, onClose }) {
  const s = useSession();
  const toast = useToast();
  const versions = useAsync(() => api.searchVersions({}), []);
  const [form, setForm] = useState({
    summary: '',
    scope: '',
    guidanceVersionId: '',
    isTemporaryException: false,
    justification: '',
    expiresAt: toLocalInput(new Date(Date.now() + 7 * 86400000)),
    supersedesDecisionId: '',
  });
  const action = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const selected = (versions.data?.results || []).find((v) => v.versionId === form.guidanceVersionId);

  const submit = async (e) => {
    e.preventDefault();
    const d = await action.run(() =>
      api.createDecision({
        projectId: s.projectId,
        summary: form.summary,
        scope: form.scope,
        guidanceVersionId: form.guidanceVersionId || null,
        isTemporaryException: form.isTemporaryException,
        justification: form.justification,
        expiresAt: form.isTemporaryException ? fromLocalInput(form.expiresAt) : undefined,
        supersedesDecisionId: form.supersedesDecisionId || null,
      })
    );
    if (d) {
      toast.push(`${d.decision.decisionId} recorded at ${fmtDateTime(d.decision.recordedAt)}. It cannot be edited; supersede it if it changes.`, { title: 'Decision recorded' });
      onDone();
      onClose();
    }
  };

  return (
    <form id="decision-form" onSubmit={submit} className="space-y-5">
      <Notice tone="neutral">
        Decisions take effect the moment they are recorded and can never be back-dated or edited. <RuleChip rule="BR09" compact />
      </Notice>
      <Field label="Decision">
        <textarea className="input" rows={3} value={form.summary} onChange={set('summary')} required placeholder="What was decided?" />
      </Field>
      <Field label="Scope" hint="The installation, equipment or activities it applies to.">
        <input className="input" value={form.scope} onChange={set('scope')} required />
      </Field>
      <Field label="Guidance relied on" optional>
        <select className="input" value={form.guidanceVersionId} onChange={set('guidanceVersionId')}>
          <option value="">None</option>
          {(versions.data?.results || []).map((v) => (
            <option key={v.versionId} value={v.versionId}>
              {v.versionId} · {v.variant} · {v.status.toLowerCase().replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </Field>
      {selected && selected.status !== 'APPROVED' && (
        <Notice tone={selected.status === 'WITHDRAWN' ? 'danger' : 'warning'}>
          {selected.status === 'WITHDRAWN'
            ? `${selected.versionId} has been withdrawn and cannot be relied on, even with an exception.`
            : `${selected.versionId} is ${selected.status.toLowerCase().replace(/_/g, ' ')}. Relying on it needs an expressly authorised temporary exception with a justification and expiry.`}
        </Notice>
      )}
      <div className="rounded-lg border border-line px-3.5">
        <Checkbox
          checked={form.isTemporaryException}
          onChange={(v) => setForm({ ...form, isTemporaryException: v })}
          description="A time-limited departure from approved guidance."
        >
          Temporary exception
        </Checkbox>
        {form.isTemporaryException && (
          <div className="space-y-4 border-t border-line py-4">
            <Field label="Justification">
              <textarea className="input" rows={2} value={form.justification} onChange={set('justification')} required />
            </Field>
            <Field label="Expires">
              <input type="datetime-local" className="input tnum" value={form.expiresAt} onChange={set('expiresAt')} required />
            </Field>
          </div>
        )}
      </div>
      <Field label="Supersedes" optional>
        <select className="input" value={form.supersedesDecisionId} onChange={set('supersedesDecisionId')}>
          <option value="">Nothing</option>
          {decisions.map((d) => (
            <option key={d.decisionId} value={d.decisionId}>
              {d.decisionId} · {d.summary.slice(0, 60)}
            </option>
          ))}
        </select>
      </Field>
      <RuleNotice error={action.error} onClose={action.reset} />
    </form>
  );
}

function AuditTrail() {
  const s = useSession();
  const [q, setQ] = useState({ at: '', action: '', subjectId: '' });
  const [applied, setApplied] = useState(q);
  const events = useAsync(
    () => api.events({ projectId: s.projectId, at: fromLocalInput(applied.at), action: applied.action, subjectId: applied.subjectId }),
    [s.projectId, applied.at, applied.action, applied.subjectId],
    !!s.projectId && s.permitted
  );
  const gate = useProjectGate();
  if (gate) return gate;
  const data = events.data;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <Card title="Point-in-time query" description="Only events up to that moment, only for projects you can access." as="aside" className="h-fit">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(q);
          }}
        >
          <Field label="As at" hint="Leave empty for now.">
            <input type="datetime-local" className="input tnum" value={q.at} onChange={(e) => setQ({ ...q, at: e.target.value })} />
          </Field>
          <Field label="Action">
            <select className="input" value={q.action} onChange={(e) => setQ({ ...q, action: e.target.value })}>
              <option value="">All actions</option>
              {ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a.charAt(0) + a.slice(1).toLowerCase().replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Subject ID" optional hint="Submission, booking, decision, version or person ID.">
            <input className="input font-mono text-[13px]" value={q.subjectId} onChange={(e) => setQ({ ...q, subjectId: e.target.value.trim() })} />
          </Field>
          <Button type="submit" icon={Search} className="w-full">
            Show events
          </Button>
        </form>
        {data && (
          <div className="mt-5 border-t border-line pt-4">
            <h3 className="eyebrow mb-2">Decisions in force then</h3>
            {data.decisionsInForce.length ? (
              <ul className="space-y-1.5 text-sm">
                {data.decisionsInForce.map((d) => (
                  <li key={d.decisionId} className="flex flex-wrap items-center gap-1.5">
                    <Mono>{d.decisionId}</Mono>
                    {d.isTemporaryException && <Pill tone="warning">Exception</Pill>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-neutral-500">None</p>
            )}
          </div>
        )}
      </Card>
      <Card
        title={data ? `${data.events.length} event${data.events.length === 1 ? '' : 's'}` : 'Events'}
        description={data ? `As at ${fmtDateTime(data.at)} · append-only` : ''}
      >
        <RuleNotice error={events.error} />
        {events.loading && !data ? <Skeleton rows={4} /> : data && <EventList events={data.events} />}
      </Card>
    </div>
  );
}

function DossierLookup() {
  const [input, setInput] = useState('SUB-SEED-0703');
  const [submissionId, setSubmissionId] = useState(null);
  return (
    <div className="space-y-5">
      <Card title="Reconstruct an inspection" description="The guidance, approvals, exceptions, qualifications and assignment as they stood at the moment of signing.">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmissionId(input.trim());
          }}
        >
          <label className="flex-1">
            <span className="sr-only">Submission ID</span>
            <input className="input font-mono text-[13px]" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Submission ID" />
          </label>
          <Button type="submit" icon={FileSearch} disabled={!input.trim()}>
            Reconstruct
          </Button>
        </form>
        <p className="mt-2 text-[13px] text-neutral-500">
          Try <Mono>SUB-SEED-0703</Mono> (the disputed K-12 inspection) or <Mono>SUB-SEED-0101</Mono> (guidance withdrawn after use).
        </p>
      </Card>
      {submissionId && <DossierView key={submissionId} submissionId={submissionId} />}
    </div>
  );
}
