import { useMemo, useState } from 'react';
import { Briefcase, Building2, CheckCircle2, CircleX, HelpCircle, RefreshCw, Send, ShieldCheck, UserCheck, UserSearch, Users } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction, useAsync } from '../../lib/useAsync';
import { ROLE_LABELS, fmtDateTime, fmtRelative, fromLocalInput, toLocalInput } from '../../lib/format';
import {
  Avatar,
  Button,
  Card,
  ChoiceCards,
  Empty,
  Field,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Pill,
  RuleNotice,
  StatusPill,
  cx,
} from '../../components/ui';

export default function AccessCentre() {
  const s = useSession();
  const canLookup = ['PROJECT_LEAD', 'KNOWLEDGE_STEWARD'].includes(s.role);

  return (
    <div>
      <PageHeader
        title="Access"
        description="Your authority on each project, worked out from HR, the project system and the client's authorised-personnel list."
        rules={['BR01']}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="space-y-5">
          <MyAccess />
          {canLookup && !s.offline && <TeamAccess />}
        </div>
        <HowItWorks />
      </div>
    </div>
  );
}

function MyAccess() {
  const s = useSession();
  const a = s.access;
  return (
    <Card
      title="Your access"
      description={s.person ? `${s.person.name} · ${ROLE_LABELS[s.person.role]} · ${s.person.organisationName}` : ''}
      actions={
        s.projectId &&
        !s.offline && (
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={s.accessLoading} onClick={s.recheckAccess}>
            Re-check
          </Button>
        )
      }
    >
      {!s.projects.length ? (
        <Empty icon={Briefcase} title="No project memberships">
          {s.person?.role === 'DIRECTOR'
            ? 'Directors see company-wide metrics only, never individual project content.'
            : 'You are not a member of any project. Knowledge search still hides client-restricted material.'}
        </Empty>
      ) : (
        <div className="space-y-5">
          {a && (
            <div
              className={cx(
                'rounded-lg border p-4',
                a.accessStatus === 'PERMITTED' ? 'border-emerald-200 bg-emerald-50/50' : a.accessStatus === 'DENIED' ? 'border-rose-200 bg-rose-50/50' : 'border-amber-200 bg-amber-50/50'
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-neutral-900">{s.project?.name || s.projectId}</span>
                <StatusPill status={a.accessStatus} />
                {a.restrictedProject && <Pill tone="neutral">Restricted project</Pill>}
              </div>
              {a.accessStatus === 'PERMITTED' ? (
                <p className="mt-1.5 text-sm text-neutral-700">HR engagement, project membership and client authorisation all agree. You can see this project's content.</p>
              ) : (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-neutral-800">
                  {a.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-neutral-500">
                Checked <time dateTime={a.checkedAt}>{fmtRelative(a.checkedAt)}</time>
                {s.offline ? ' · last known result (offline)' : ''}
              </p>
            </div>
          )}
          <RuleNotice error={s.accessError} />

          <div>
            <h3 className="eyebrow mb-2">All your projects</h3>
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
              {s.projects.map((p) => (
                <li key={p.projectId}>
                  <button
                    type="button"
                    onClick={() => s.setProjectId(p.projectId)}
                    className={cx('flex min-h-[52px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left transition hover:bg-neutral-50', p.projectId === s.projectId && 'bg-accent-50/50')}
                  >
                    <span className="mono text-neutral-500">{p.projectId}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">{p.name}</span>
                    {p.region && <span className="text-xs text-neutral-500">{p.region}</span>}
                    <StatusPill status={p.accessStatus} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}

const SOURCE_META = {
  HR: { label: 'HR engagement', icon: UserCheck, explain: 'Is the person currently employed or engaged?' },
  PROJECT: { label: 'Project membership', icon: Users, explain: 'Does the project system list them on this project?' },
  CLIENT: { label: 'Client authorisation', icon: Building2, explain: "Is the person on the client's authorised-personnel list?" },
};

function TeamAccess() {
  const s = useSession();
  const toast = useToast();
  const [personId, setPersonId] = useState('');
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const canQuery = !!personId && !!s.projectId && s.permitted;
  const lookup = useAsync(() => api.corporateLookup(personId, s.projectId), [personId, s.projectId], canQuery);
  const d = lookup.data;
  const others = useMemo(() => s.persons.filter((p) => p.personId !== s.personId), [s.persons, s.personId]);

  return (
    <Card
      title="Check a colleague's access"
      description={`Source-by-source view for ${s.projectId || 'the selected project'}. Conflicting records never grant access.`}
      actions={
        <Button size="sm" variant="secondary" icon={Send} onClick={() => setFeedOpen(true)}>
          Simulate corporate message
        </Button>
      }
    >
      {!s.projectId || !s.permitted ? (
        <Notice tone="neutral">You need current access to a project before you can look up who else can see it.</Notice>
      ) : (
        <div className="space-y-4">
          <Field label="Person">
            <select className="input" value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">Choose someone…</option>
              {others.map((p) => (
                <option key={p.personId} value={p.personId}>
                  {p.name} · {ROLE_LABELS[p.role]} · {p.organisationName}
                </option>
              ))}
            </select>
          </Field>

          {!personId && (
            <Empty icon={UserSearch} title="Look up anyone in the directory">
              Try <strong>Samuel Adeyemi</strong> on PRJ-NG-201 to see an HR record that contradicts project membership.
            </Empty>
          )}
          {lookup.loading && <Loading label="Asking corporate sources…" />}
          <RuleNotice error={lookup.error} />

          {d && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3.5">
                <Avatar name={d.person?.name} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-neutral-900">{d.person?.name || d.personId}</p>
                  <p className="text-xs text-neutral-500">
                    {d.person ? `${ROLE_LABELS[d.person.role]} · ${s.orgName(d.person.organisationId)}` : 'Not in HR records'}
                  </p>
                </div>
                <StatusPill status={d.access.accessStatus} />
                {s.role === 'PROJECT_LEAD' && (
                  <Button size="sm" icon={ShieldCheck} onClick={() => setVerifyOpen(true)}>
                    Verify access
                  </Button>
                )}
              </div>

              {d.access.reasons.length > 0 && (
                <Notice tone={d.access.accessStatus === 'DENIED' ? 'danger' : 'warning'} title="Why">
                  <ul className="list-disc space-y-0.5 pl-5">
                    {d.access.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </Notice>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <SourceCard source="HR" ok={d.sources.HR.active} message={d.sources.HR.lastMessage} />
                <SourceCard source="PROJECT" ok={d.sources.PROJECT.member} message={d.sources.PROJECT.lastMessage} />
                <SourceCard
                  source="CLIENT"
                  ok={!d.sources.CLIENT.required ? null : d.sources.CLIENT.authorised}
                  notRequired={!d.sources.CLIENT.required}
                  message={d.sources.CLIENT.lastMessage}
                />
              </div>

              {d.sourceRecords.length > 0 && (
                <div>
                  <h3 className="eyebrow mb-2">Corporate messages received</h3>
                  <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                    {[...d.sourceRecords]
                      .sort((x, y) => new Date(y.receivedAt) - new Date(x.receivedAt))
                      .map((r, i) => (
                        <li key={`${r.source}-${r.receivedAt}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
                          <span className="w-36 font-medium text-neutral-800">{SOURCE_META[r.source]?.label || r.source}</span>
                          <Pill tone={r.granted ? 'success' : 'danger'}>{r.granted ? 'Grants' : 'Revokes'}</Pill>
                          {r.superseded && (
                            <Pill tone="neutral" title="Issued before a message already received from this source, so it was ignored">
                              Late · ignored
                            </Pill>
                          )}
                          <span className="text-xs text-neutral-500">
                            issued <time className="tnum">{fmtDateTime(r.issuedAt)}</time> · received <time className="tnum">{fmtDateTime(r.receivedAt)}</time>
                          </span>
                          {r.note && <span className="basis-full text-xs text-neutral-600">{r.note}</span>}
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {d && (
        <VerifyModal
          open={verifyOpen}
          onClose={() => setVerifyOpen(false)}
          person={d.person ? { ...d.person, personId: d.personId } : { personId: d.personId, name: d.personId }}
          current={d.access.accessStatus}
          onDone={(r) => {
            setVerifyOpen(false);
            toast.push(`${d.person?.name || d.personId} is now ${r.accessStatus === 'PERMITTED' ? 'permitted' : 'denied'} on ${r.projectId}.`, { title: 'Access verified' });
            lookup.reload();
          }}
        />
      )}
      <FeedModal
        open={feedOpen}
        onClose={() => setFeedOpen(false)}
        defaultPersonId={personId}
        onDone={() => {
          if (personId) lookup.reload();
          s.refresh();
        }}
      />
    </Card>
  );
}

function SourceCard({ source, ok, message, notRequired }) {
  const meta = SOURCE_META[source];
  const Icon = meta.icon;
  return (
    <div className="rounded-lg border border-line p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Icon className="h-4 w-4 text-neutral-400" aria-hidden="true" />
        {notRequired ? (
          <Pill tone="neutral">Not required</Pill>
        ) : ok ? (
          <Pill tone="success" icon={CheckCircle2}>
            Confirmed
          </Pill>
        ) : (
          <Pill tone="danger" icon={CircleX}>
            Not confirmed
          </Pill>
        )}
      </div>
      <p className="mt-2 text-sm font-medium text-neutral-900">{meta.label}</p>
      <p className="mt-0.5 text-xs text-neutral-500">{meta.explain}</p>
      <p className="mt-2 text-xs text-neutral-500">
        {message ? (
          <>
            Last message <time className="tnum">{fmtDateTime(message.issuedAt)}</time>
          </>
        ) : (
          'No message received'
        )}
      </p>
    </div>
  );
}

function VerifyModal({ open, onClose, person, current, onDone }) {
  const s = useSession();
  const [status, setStatus] = useState('PERMITTED');
  const [note, setNote] = useState('');
  const action = useAction();
  const submit = async () => {
    const r = await action.run(() => api.verifyAccess({ personId: person.personId, projectId: s.projectId, accessStatus: status, note }));
    if (r) {
      setNote('');
      onDone(r);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Verify ${person.name}'s access`}
      description={`Record what you confirmed with the sources for ${s.projectId}. It stands until a newer corporate message arrives.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={action.busy} disabled={!note.trim()}>
            Record verification
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-neutral-600">
          Currently <StatusPill status={current} />
        </p>
        <ChoiceCards
          name="verify"
          columns={2}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'PERMITTED', label: 'Permit', description: 'Sources confirmed the person should have access.' },
            { value: 'DENIED', label: 'Deny', description: 'The person should not see this project.' },
          ]}
        />
        <Field label="What did you check?" hint="Kept in the audit trail.">
          <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed with Houston HR that the duplicate ID belongs to a different person." />
        </Field>
        <RuleNotice error={action.error} />
      </div>
    </Modal>
  );
}

function FeedModal({ open, onClose, defaultPersonId, onDone }) {
  const s = useSession();
  const toast = useToast();
  const [form, setForm] = useState(() => ({ source: 'HR', personId: '', projectId: '', granted: 'true', issuedAt: toLocalInput(new Date()), note: '' }));
  const action = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const effectivePerson = form.personId || defaultPersonId;
  const effectiveProject = form.projectId || s.projectId;

  const submit = async () => {
    const r = await action.run(() =>
      api.corporateFeed({
        source: form.source,
        personId: effectivePerson,
        projectId: form.source === 'HR' && !form.projectId ? undefined : effectiveProject,
        granted: form.granted === 'true',
        issuedAt: fromLocalInput(form.issuedAt),
        note: form.note,
      })
    );
    if (r) {
      const ignored = r.results.filter((x) => x.lateMessageIgnored).length;
      toast.push(
        ignored
          ? `${ignored} of ${r.results.length} record(s) ignored: the message is older than one already received from ${form.source}.`
          : `Applied to ${r.results.map((x) => `${x.projectId} (${x.accessStatus.replace(/_/g, ' ').toLowerCase()})`).join(', ') || 'no projects'}.`,
        { title: 'Corporate message received', tone: ignored ? 'warning' : 'success' }
      );
      onDone();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Simulate a corporate message"
      description="Stands in for the HR, project-system and client-list integrations. Late messages are ignored; contradictions require verification."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={action.busy} disabled={!effectivePerson}>
            Send message
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Source">
          <select className="input" value={form.source} onChange={set('source')}>
            <option value="HR">HR (applies to all of the person's projects)</option>
            <option value="PROJECT">Project system</option>
            <option value="CLIENT">Client authorised-personnel list</option>
          </select>
        </Field>
        <Field label="Message">
          <select className="input" value={form.granted} onChange={set('granted')}>
            <option value="true">Grants / confirms</option>
            <option value="false">Revokes / ends</option>
          </select>
        </Field>
        <Field label="Person" hint="Legacy IDs from acquired offices are matched too.">
          <select className="input" value={form.personId || defaultPersonId || ''} onChange={set('personId')}>
            <option value="">Choose…</option>
            {s.persons.map((p) => (
              <option key={p.personId} value={p.personId}>
                {p.name} ({p.personId})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Project" hint={form.source === 'HR' ? 'Leave as is to apply to every project.' : undefined}>
          <select className="input" value={form.projectId} onChange={set('projectId')}>
            {form.source === 'HR' && <option value="">All projects</option>}
            {form.source !== 'HR' && <option value="">{s.projectId}</option>}
            {s.projects
              .filter((p) => form.source === 'HR' || p.projectId !== s.projectId)
              .map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectId}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Issued at" hint="Set it in the past to simulate a message that arrives late.">
          <input type="datetime-local" className="input" value={form.issuedAt} onChange={set('issuedAt')} />
        </Field>
        <Field label="Note" optional>
          <input className="input" value={form.note} onChange={set('note')} placeholder="e.g. Contract ended 30 Nov" />
        </Field>
      </div>
      <RuleNotice error={action.error} className="mt-4" />
    </Modal>
  );
}

function HowItWorks() {
  return (
    <Card title="How access is decided" as="aside" className="h-fit">
      <ol className="space-y-4 text-sm">
        {Object.entries(SOURCE_META).map(([k, m], i) => (
          <li key={k} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-semibold text-neutral-600 tnum">{i + 1}</span>
            <span>
              <span className="font-medium text-neutral-900">{m.label}</span>
              <span className="block text-neutral-500">{m.explain}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 space-y-2.5 border-t border-line pt-4 text-[13px] text-neutral-600">
        <p className="flex items-start gap-2">
          <StatusPill status="PERMITTED" /> <span>All sources agree.</span>
        </p>
        <p className="flex items-start gap-2">
          <StatusPill status="DENIED" /> <span>A source says no, or you are not on the client's list.</span>
        </p>
        <p className="flex items-start gap-2">
          <StatusPill status="VERIFICATION_REQUIRED" /> <span>Sources contradict each other. A Project Lead must confirm before anything is shown.</span>
        </p>
        <p className="flex items-start gap-2 pt-1 text-neutral-500">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Restricted project names stay hidden from anyone whose access is not current.
        </p>
      </div>
    </Card>
  );
}
