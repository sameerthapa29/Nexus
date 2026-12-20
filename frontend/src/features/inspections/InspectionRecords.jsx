import { useState } from 'react';
import { AlertTriangle, ClipboardList, FileSearch, GitMerge, Lock, RefreshCw, Scale } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction, useAsync } from '../../lib/useAsync';
import { fmtDateTime, fmtRelative } from '../../lib/format';
import { Button, Card, ChoiceCards, Drawer, Empty, Field, KeyValue, Loading, Modal, Mono, Notice, Pill, RuleChip, RuleNotice, Skeleton, StatusPill, Timeline, cx } from '../../components/ui';
import DossierView from '../evidence/DossierView';

/** Server-side inspection chains for the project, with Project Lead conflict resolution (UC10). */
export default function InspectionRecords({ refreshKey }) {
  const s = useSession();
  const list = useAsync(() => api.inspections(s.projectId), [s.projectId, refreshKey]);
  const [open, setOpen] = useState(null);
  const inspections = list.data?.inspections || [];
  const conflicts = inspections.reduce((n, i) => n + i.openConflicts, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-neutral-500">
          {conflicts > 0 ? (
            <>
              <strong className="text-amber-800 tnum">{conflicts}</strong> submission{conflicts > 1 ? 's' : ''} awaiting conflict review
              {s.role === 'PROJECT_LEAD' ? '. Open one to resolve it.' : '.'}
            </>
          ) : (
            'Signed originals are immutable. Resolutions are linked revisions.'
          )}
        </p>
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={list.reload} loading={list.loading}>
          Refresh
        </Button>
      </div>
      <RuleNotice error={list.error} />
      {list.loading && !list.data ? (
        <Skeleton rows={3} />
      ) : !inspections.length ? (
        <Empty icon={ClipboardList} title="No inspections on this project yet" />
      ) : (
        <Card bodyClassName="p-0" className="overflow-hidden">
          <ul className="divide-y divide-line">
            {inspections.map((i) => {
              const latest = i.records[0];
              return (
                <li key={i.inspectionId}>
                  <button type="button" onClick={() => setOpen(i.inspectionId)} className="flex w-full flex-col gap-1.5 px-5 py-3.5 text-left transition hover:bg-neutral-50 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Mono className="font-medium text-neutral-900">{i.inspectionId}</Mono>
                        {i.openConflicts > 0 && (
                          <Pill tone="warning" icon={AlertTriangle}>
                            {i.openConflicts} in conflict review
                          </Pill>
                        )}
                      </div>
                      {latest?.observations && <p className="mt-0.5 truncate text-[13px] text-neutral-500">{latest.observations}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-xs text-neutral-500">
                      <span className="tnum">{i.records.length} record{i.records.length > 1 ? 's' : ''}</span>
                      {latest && <time className="tnum">{fmtRelative(latest.receivedAt)}</time>}
                      {latest && <StatusPill status={latest.status} />}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? <Mono className="text-base text-neutral-900">{open}</Mono> : ''} subtitle={<span className="eyebrow">Inspection chain</span>} width="max-w-3xl">
        {open && <Chain key={open} inspectionId={open} onChanged={list.reload} />}
      </Drawer>
    </div>
  );
}

function Chain({ inspectionId, onChanged }) {
  const s = useSession();
  const chain = useAsync(() => api.inspectionChain(inspectionId), [inspectionId]);
  const [dossier, setDossier] = useState(null);
  const [resolving, setResolving] = useState(null);
  const records = chain.data?.records || [];

  if (chain.loading) return <Loading />;
  if (chain.error) return <RuleNotice error={chain.error} />;

  const latestAccepted = [...records].reverse().find((r) => r.status === 'ACCEPTED' && r.kind === 'FIELD_SUBMISSION');
  const canDossier = (r) => ['PROJECT_LEAD', 'KNOWLEDGE_STEWARD'].includes(s.role) || r.engineerId === s.personId;

  return (
    <>
      <Timeline
        items={records.map((r) => ({
          key: r.submissionId,
          dot: r.kind === 'RESOLUTION' ? 'bg-sky-500' : r.status === 'CONFLICT_REVIEW' ? 'bg-amber-500' : 'bg-emerald-500',
          content: (
            <RecordCard
              record={r}
              onDossier={canDossier(r) && r.kind === 'FIELD_SUBMISSION' ? () => setDossier(r.submissionId) : null}
              onResolve={r.status === 'CONFLICT_REVIEW' && s.role === 'PROJECT_LEAD' ? () => setResolving(r) : null}
            />
          ),
        }))}
      />
      <Modal open={!!dossier} size="xl" title="Evidence at signing time" description={dossier ? `Reconstructed for ${dossier}` : ''} onClose={() => setDossier(null)}>
        {dossier && <DossierView submissionId={dossier} />}
      </Modal>
      {resolving && (
        <ResolveModal
          record={resolving}
          latestAccepted={latestAccepted}
          onClose={() => setResolving(null)}
          onDone={() => {
            setResolving(null);
            chain.reload();
            onChanged();
          }}
        />
      )}
    </>
  );
}

function RecordCard({ record: r, onDossier, onResolve }) {
  const s = useSession();
  const resolution = r.kind === 'RESOLUTION';
  return (
    <article className={cx('rounded-xl border p-4', resolution ? 'border-sky-200 bg-sky-50/30' : r.status === 'CONFLICT_REVIEW' ? 'border-amber-200 bg-amber-50/30' : 'border-line bg-white')}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={r.status} />
        {resolution ? (
          <Pill tone="info" icon={GitMerge}>
            Linked resolution · not client-signed
          </Pill>
        ) : (
          <Pill tone="neutral" icon={Lock}>
            Client-signed original · read-only
          </Pill>
        )}
      </div>
      <Mono className="mt-2 block text-[12px] text-neutral-500">{r.submissionId}</Mono>
      <KeyValue
        className="mt-3 text-[13px]"
        items={[
          ['Engineer', s.personName(r.engineerId)],
          ['Guidance', <Mono>{r.resourceVersionId}</Mono>],
          ['Revision of', r.revisionOf && <Mono>{r.revisionOf}</Mono>],
          ['Received', <time className="tnum">{fmtDateTime(r.receivedAt)}</time>],
          ['Signed', r.signedAt && <span className="tnum">{`${fmtDateTime(r.signedAt)} · ${r.clientSignatory}`}</span>],
          ['Guidance downloaded', r.guidanceVersionAtCapture?.downloadedAt && <time className="tnum">{fmtDateTime(r.guidanceVersionAtCapture.downloadedAt)}</time>],
        ]}
      />
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-neutral-800">{r.observations}</p>
      {r.clientSignatureRef && <img src={r.clientSignatureRef} alt={`Signature of ${r.clientSignatory}`} className="mt-3 h-16 rounded-md border border-line bg-white" />}
      {r.resolution && (
        <p className="mt-3 text-[13px] text-sky-900">
          {r.resolution.decision === 'CONSOLIDATE' ? 'Consolidated' : r.resolution.decision === 'ACCEPT_AS_IS' ? 'Accepted as submitted' : 'Escalated'} by {s.personName(r.resolution.resolvedBy)},{' '}
          <time className="tnum">{fmtDateTime(r.resolution.resolvedAt)}</time>
          {r.resolution.notes ? `: ${r.resolution.notes}` : ''}
        </p>
      )}
      {r.conflictNotes?.length > 0 && (
        <Notice tone="warning" title="Why this needs review" className="mt-3">
          <ul className="list-disc space-y-0.5 pl-5">
            {r.conflictNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Notice>
      )}
      {(onDossier || onResolve) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onResolve && (
            <Button size="sm" icon={Scale} onClick={onResolve}>
              Resolve conflict
            </Button>
          )}
          {onDossier && (
            <Button size="sm" variant="secondary" icon={FileSearch} onClick={onDossier}>
              Evidence at signing time
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

function ResolveModal({ record, latestAccepted, onClose, onDone }) {
  const s = useSession();
  const toast = useToast();
  const [decision, setDecision] = useState('CONSOLIDATE');
  const [text, setText] = useState(
    latestAccepted && latestAccepted.submissionId !== record.submissionId
      ? `Latest accepted findings (${latestAccepted.submissionId}):\n${latestAccepted.observations}\n\nAdditional findings from ${record.submissionId}:\n${record.observations}`
      : record.observations
  );
  const [notes, setNotes] = useState('');
  const [guidanceId, setGuidanceId] = useState('');
  const approved = useAsync(() => api.searchVersions({ status: 'APPROVED' }), []);
  const action = useAction();

  const submit = async () => {
    const d = await action.run(() =>
      api.resolveConflict(record.submissionId, { decision, consolidatedObservations: decision === 'CONSOLIDATE' ? text : undefined, notes, resourceVersionId: guidanceId || undefined })
    );
    if (d) {
      toast.push(
        d.resolution ? `Linked revision ${d.resolution.submissionId} created. The signed original ${record.submissionId} is untouched.` : 'Left open for further review.',
        { title: d.resolution ? 'Conflict resolved' : 'Escalated', tone: d.resolution ? 'success' : 'warning', duration: 7000 }
      );
      onDone();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Resolve conflict"
      description="Your decision is recorded as a new record linked to the original. The client-signed original is never changed."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={action.busy} disabled={decision === 'CONSOLIDATE' && !text.trim()}>
            {decision === 'ESCALATE' ? 'Escalate' : 'Record resolution'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-neutral-50/70 p-4">
          <div className="mb-3 flex items-center gap-2">
            <Lock className="h-4 w-4 text-neutral-500" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Client-signed original</h3>
            <span className="ml-auto">
              <RuleChip rule="BR08" compact />
            </span>
          </div>
          <Mono className="block text-[12px] text-neutral-500">{record.submissionId}</Mono>
          <p className="mt-1 text-[13px] text-neutral-600">
            {s.personName(record.engineerId)} · signed <time className="tnum">{fmtDateTime(record.signedAt)}</time> by {record.clientSignatory}
          </p>
          <p className="mt-3 whitespace-pre-wrap rounded-lg border border-line bg-white p-3 text-sm leading-relaxed text-neutral-800">{record.observations}</p>
          {record.clientSignatureRef && <img src={record.clientSignatureRef} alt={`Signature of ${record.clientSignatory}`} className="mt-3 h-14 rounded-md border border-line bg-white" />}
          {record.conflictNotes?.length > 0 && (
            <ul className="mt-3 list-disc space-y-0.5 pl-5 text-[13px] text-amber-900">
              {record.conflictNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <ChoiceCards
            name="decision"
            value={decision}
            onChange={setDecision}
            options={[
              { value: 'CONSOLIDATE', label: 'Consolidate', description: 'Write a combined record.' },
              { value: 'ACCEPT_AS_IS', label: 'Accept as is', description: 'The findings stand.' },
              { value: 'ESCALATE', label: 'Escalate', description: 'Leave open for review.' },
            ]}
          />
          {decision === 'CONSOLIDATE' && (
            <Field label="Consolidated record">
              <textarea className="input text-[13px]" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          )}
          {decision !== 'ESCALATE' && (
            <Field label="Guidance for the linked record" hint="Optionally point the resolution at guidance that is approved now.">
              <select className="input" value={guidanceId} onChange={(e) => setGuidanceId(e.target.value)}>
                <option value="">Keep {record.resourceVersionId}</option>
                {(approved.data?.results || []).map((v) => (
                  <option key={v.versionId} value={v.versionId}>
                    {v.versionId} · {v.variant}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Basis for the decision" optional>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Confirmed with the client on site" />
          </Field>
          <RuleNotice error={action.error} onClose={action.reset} />
        </section>
      </div>
    </Modal>
  );
}
