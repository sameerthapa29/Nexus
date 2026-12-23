import { useState } from 'react';
import { AlertTriangle, ArrowUpRight, FileSignature, GitBranch, Lock, Send, Undo2 } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction, useAsync } from '../../lib/useAsync';
import { fmtDateTime } from '../../lib/format';
import {
  Button,
  Checkbox,
  ChoiceCards,
  Drawer,
  Empty,
  Field,
  KeyValue,
  Loading,
  Modal,
  Mono,
  Notice,
  Pill,
  RuleChip,
  RuleNotice,
  Segmented,
  StatusPill,
  Timeline,
} from '../../components/ui';
import WithdrawalModal from './WithdrawalModal';

export function UsagePill({ v }) {
  if (v.usableForNewWork) return <Pill tone="success">Usable for new work</Pill>;
  if (['DRAFT', 'IN_REVIEW', 'REJECTED', 'CHANGES_REQUESTED'].includes(v.status)) return <Pill tone="accent">Not yet approved</Pill>;
  return <Pill tone="neutral" title="Kept as evidence of past work, but not for new work (BR04)">Evidence only</Pill>;
}

const STATUS_DOT = { APPROVED: 'bg-emerald-500', IN_REVIEW: 'bg-accent-500', DRAFT: 'bg-neutral-400', WITHDRAWN: 'bg-rose-500', SUPERSEDED: 'bg-neutral-300' };

export default function VersionDrawer({ versionId, onClose, onSelect, onDerive, onChanged }) {
  const open = !!versionId;
  return (
    <Drawer open={open} onClose={onClose} title={open ? <DrawerTitle versionId={versionId} /> : ''} width="max-w-3xl">
      {open && <VersionBody key={versionId} versionId={versionId} onSelect={onSelect} onDerive={onDerive} onChanged={onChanged} />}
    </Drawer>
  );
}

function DrawerTitle({ versionId }) {
  return <Mono className="text-base text-neutral-900">{versionId}</Mono>;
}

function VersionBody({ versionId, onSelect, onDerive, onChanged }) {
  const s = useSession();
  const toast = useToast();
  const detail = useAsync(() => api.getVersion(versionId), [versionId]);
  const v = detail.data?.version;
  const history = useAsync(() => api.history(v.resourceId), [v?.resourceId], !!v);
  const [tab, setTab] = useState('overview');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const draftAction = useAction();
  const [edit, setEdit] = useState(null);

  if (detail.loading) return <Loading />;
  if (detail.error) return <RuleNotice error={detail.error} />;
  if (!v) return null;

  const canAuthor = ['KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'].includes(s.role);
  const canReview = ['KNOWLEDGE_REVIEWER', 'KNOWLEDGE_STEWARD'].includes(s.role);
  const refresh = () => {
    detail.reload();
    history.reload();
    onChanged();
  };
  const previous = v.previousSubmissions || [];
  const returned = ['REJECTED', 'CHANGES_REQUESTED'].includes(v.status);
  const canEdit = canAuthor && v.authorId === s.personId && (returned || v.status === 'DRAFT');
  const feedback = (returned ? v : previous.at(-1))?.reviews.at(-1);
  const draft = { title: v.title, content: v.content, applicability: v.applicability || '', revision: v.__v ?? 0 };
  const save = async (submit) => {
    const r = await draftAction.run(() => api.updateDraft(v.versionId, edit || draft, submit));
    if (r) {
      toast.push(v.versionId, { title: submit ? 'Submitted for review' : 'Draft saved' });
      setEdit(null);
      refresh();
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-xl font-semibold leading-snug">{v.title}</h3>
        <p className="mt-1 text-sm text-neutral-500">
          <Mono>{v.resourceId}</Mono> · version {v.versionNumber} · {v.variant}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <StatusPill status={v.status} />
          <UsagePill v={v} />
          {v.restrictedClient && (
            <Pill tone="neutral" icon={Lock}>
              Restricted to {s.orgName(v.restrictedClient)}
            </Pill>
          )}
          {v.hasRestrictedReuse && <Pill tone="warning">Contains a consult-only section</Pill>}
          {v.hasWithdrawnContribution && <Pill tone="danger">Contains a withdrawn contribution</Pill>}
        </div>
      </div>

      {canEdit && feedback && (
        <Notice tone="warning" title={`Feedback from ${s.personName(feedback.reviewerId)}`}>
          {feedback.notes || 'No comments provided.'}
        </Notice>
      )}
      {edit && (
        <div className="space-y-4">
          <Field label="Title">
            <input className="input" value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} />
          </Field>
          <Field label="Applicability" optional>
            <input className="input" value={edit.applicability} onChange={e => setEdit({ ...edit, applicability: e.target.value })} />
          </Field>
          <Field label="Content">
            <textarea rows={10} className="input" value={edit.content} onChange={e => setEdit({ ...edit, content: e.target.value })} />
          </Field>
          {returned && <p className="text-sm">Saving keeps the previous copy and feedback in Reviews. Approvals start over.</p>}
          <div className="flex flex-wrap gap-2">
            <Button icon={Send} loading={draftAction.busy} onClick={() => save(true)}>
              {returned || previous.length ? 'Resubmit for review' : 'Submit for review'}
            </Button>
            <Button variant="secondary" disabled={draftAction.busy} onClick={() => save(false)}>Save draft</Button>
            <Button variant="ghost" disabled={draftAction.busy} onClick={() => { setEdit(null); draftAction.reset(); }}>Cancel</Button>
          </div>
        </div>
      )}
      {!edit && (canAuthor || canReview) && (
        <div className="flex flex-wrap gap-2">
          {canReview && v.status === 'IN_REVIEW' && (
            <Button icon={FileSignature} onClick={() => setReviewOpen(true)}>
              Record review
            </Button>
          )}
          {canEdit && (
            <Button onClick={() => setEdit(draft)}>{returned ? 'Edit & resubmit' : 'Edit draft'}</Button>
          )}
          {canAuthor && v.status === 'DRAFT' && (canEdit || s.role === 'KNOWLEDGE_STEWARD') && (
            <Button icon={Send} loading={draftAction.busy} onClick={() => save(true)}>
              Submit for review
            </Button>
          )}
          {canAuthor && v.status === 'APPROVED' && (
            <Button variant="secondary" icon={GitBranch} onClick={() => onDerive(v)}>
              Derive revision or variant
            </Button>
          )}
          {canAuthor && (
            <Button variant="secondary" icon={Undo2} onClick={() => setWithdrawOpen(true)}>
              Withdraw contribution
            </Button>
          )}
        </div>
      )}
      <RuleNotice error={draftAction.error} onClose={draftAction.reset} />

      {v.status === 'IN_REVIEW' && (
        <ApprovalProgress approvals={v.approvals} required={v.requiredApprovals} />
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'contributions', label: 'Contributions', count: v.contributions.length },
          { value: 'reviews', label: 'Reviews', count: previous.reduce((n, p) => n + p.reviews.length, v.reviews.length) },
          { value: 'history', label: 'History' },
        ]}
      />

      {tab === 'overview' && (
        <div className="space-y-5">
          <KeyValue
            items={[
              ['Applicability', v.applicability],
              ['Author', s.personName(v.authorId)],
              [
                'Based on',
                v.basedOnVersionId && (
                  <button type="button" className="inline-flex items-center gap-1 text-accent-700 hover:underline" onClick={() => onSelect(v.basedOnVersionId)}>
                    <Mono className="text-accent-700">{v.basedOnVersionId}</Mono>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                ),
              ],
              [
                'Superseded by',
                v.supersededBy && (
                  <button type="button" className="inline-flex items-center gap-1 text-accent-700 hover:underline" onClick={() => onSelect(v.supersededBy)}>
                    <Mono className="text-accent-700">{v.supersededBy}</Mono>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                ),
              ],
              ['Approved', v.approvedAt && <time className="tnum">{fmtDateTime(v.approvedAt)}</time>],
              ['Approvals', <span className="tnum">{`${v.approvals} of ${v.requiredApprovals} required`}</span>],
              ['Withdrawal reason', v.withdrawalReason],
            ]}
          />
          <div>
            <h4 className="eyebrow mb-2">Content</h4>
            <div className="whitespace-pre-wrap rounded-lg border border-line bg-neutral-50/60 p-4 text-[14px] leading-relaxed text-neutral-800">{v.content}</div>
            {v.status === 'APPROVED' && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-neutral-500">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Approved content is fixed. Changes create a new version. <RuleChip rule="BR02" compact />
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'contributions' && (
        <div className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-sm text-neutral-500">
            Who owns each section, and on what terms it may be reused. <RuleChip rule="BR04" />
          </p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {v.contributions.map((c) => (
              <li key={c.contributionId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-neutral-900">{c.section || 'Whole document'}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {s.orgName(c.ownerOrganisationId)}
                    {c.contributorId ? ` · ${s.personName(c.contributorId)}` : ''}
                  </p>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    <Mono className="text-neutral-400">{c.contributionId}</Mono>
                    {c.inheritedFrom && (
                      <>
                        {' '}
                        inherited from <Mono className="text-neutral-400">{c.inheritedFrom}</Mono>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 sm:justify-end">
                  <StatusPill status={c.permissionStatus} />
                  {c.restrictedReuse && <Pill tone="warning">Consult only</Pill>}
                  {c.withdrawn && <Pill tone="danger">Withdrawn {fmtDateTime(c.withdrawnAt)}</Pill>}
                  {c.withdrawalRequested && !c.withdrawn && <Pill tone="warning">Withdrawal requested</Pill>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-sm text-neutral-500">
            Each decision applies to the exact version named. <RuleChip rule="BR03" />
          </p>
          {previous.map((copy, i) => (
            <details key={i} className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer">Earlier submission {i + 1} · {copy.title}</summary>
              <p className="my-2 text-sm">{copy.applicability}</p>
              <p className="whitespace-pre-wrap">{copy.content}</p>
              {copy.reviews.map(r => (
                <p key={r.reviewerId} className="mt-3 text-sm">
                  <StatusPill status={r.outcome} /> {s.personName(r.reviewerId)} · {fmtDateTime(r.reviewedAt)} {r.notes}
                </p>
              ))}
            </details>
          ))}
          {v.reviews.length ? (
            <ul className="space-y-2">
              {v.reviews.map((r) => (
                <li key={`${r.reviewerId}-${r.reviewedAt}`} className="rounded-lg border border-line p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={r.outcome} />
                    <span className="text-sm font-medium text-neutral-900">{s.personName(r.reviewerId)}</span>
                    <span className="text-xs text-neutral-500">
                      on <Mono>{r.versionId}</Mono>
                    </span>
                    <time className="ml-auto text-xs text-neutral-500 tnum">{fmtDateTime(r.reviewedAt)}</time>
                  </div>
                  {r.notes && <p className="mt-1.5 text-sm text-neutral-700">{r.notes}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No decisions on the current submission" />
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h4 className="eyebrow mb-3">This version</h4>
            <Timeline
              items={v.statusHistory.map((h) => ({
                key: `${h.status}-${h.at}`,
                dot: STATUS_DOT[h.status],
                content: (
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill status={h.status} />
                      <time className="text-xs text-neutral-500 tnum">{fmtDateTime(h.at)}</time>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600">
                      {s.personName(h.by)}
                      {h.note ? ` · ${h.note}` : ''}
                    </p>
                  </div>
                ),
              }))}
            />
          </div>
          <div>
            <h4 className="eyebrow mb-3">All versions of {v.resourceId}</h4>
            {history.loading && <Loading />}
            <RuleNotice error={history.error} />
            {history.data && (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {history.data.versions.map((h) => (
                  <li key={h.versionId}>
                    <button
                      type="button"
                      onClick={() => onSelect(h.versionId)}
                      disabled={h.versionId === v.versionId}
                      className="flex min-h-[48px] w-full flex-wrap items-center gap-x-2 gap-y-1 px-3.5 py-2.5 text-left hover:bg-neutral-50 disabled:cursor-default disabled:bg-accent-50/40"
                    >
                      <Mono className={h.versionId === v.versionId ? 'font-semibold text-neutral-900' : 'text-accent-700'}>{h.versionId}</Mono>
                      <span className="text-xs text-neutral-500">{h.variant}</span>
                      <StatusPill status={h.status} className="ml-auto" />
                      {h.basedOnVersionId && <span className="basis-full text-[11px] text-neutral-400">from {h.basedOnVersionId}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <ReviewModal open={reviewOpen} version={v} round={previous.length} onClose={() => setReviewOpen(false)} onDone={refresh} />
      <WithdrawalModal open={withdrawOpen} version={v} onClose={() => setWithdrawOpen(false)} onDone={refresh} />
    </div>
  );
}

function ApprovalProgress({ approvals, required }) {
  return (
    <div className="rounded-lg border border-line p-3.5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-neutral-800">Approvals</span>
        <span className="text-neutral-500 tnum">
          {approvals} of {required}
        </span>
      </div>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {Array.from({ length: required }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < approvals ? 'bg-emerald-500' : 'bg-neutral-200'}`} />
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">Released automatically when the last required independent approval is recorded.</p>
    </div>
  );
}

function ReviewModal({ open, version, round, onClose, onDone }) {
  const s = useSession();
  const toast = useToast();
  const [outcome, setOutcome] = useState('APPROVED');
  const [notes, setNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const action = useAction();

  const ownSection = version.contributions.some((c) => c.contributorId === s.personId);
  const isAuthor = version.authorId === s.personId;
  const alreadyReviewed = version.reviews.some((r) => r.reviewerId === s.personId);

  const submit = async () => {
    const d = await action.run(() => api.review(version.versionId, {
      outcome, notes, reviewedVersionId: version.versionId, round,
    }));
    if (!d) return;
    toast.push(
      d.released
        ? `${version.versionId} is approved and released${d.superseded.length ? `. ${d.superseded.join(', ')} superseded.` : '.'}`
        : outcome === 'APPROVED' ? `Recorded. ${d.approvalsRecorded} of ${d.approvalsRequired} approvals so far.` : 'Returned to the author for editing.',
      { title: d.released ? 'Version released' : 'Review recorded' }
    );
    setNotes('');
    setConfirmed(false);
    onClose();
    onDone();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record review decision"
      description="Your decision applies only to the exact version shown, never to later edits."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={action.busy} disabled={!confirmed}>
            Record decision
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {(ownSection || isAuthor) && (
          <Notice tone="warning" icon={AlertTriangle} title="Conflict of interest">
            You {isAuthor ? 'authored' : 'contributed a section of'} this version, so the server will refuse your review. Another reviewer must decide. <RuleChip rule="BR03" compact />
          </Notice>
        )}
        {alreadyReviewed && <Notice tone="info">You have already recorded a decision on this version.</Notice>}
        <div className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5 text-sm">
          <span className="text-neutral-500">Version reviewed</span>
          <Mono className="text-neutral-900">{version.versionId}</Mono>
        </div>
        <ChoiceCards
          name="outcome"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'APPROVED', label: 'Approve' },
            { value: 'CHANGES_REQUESTED', label: 'Request changes' },
            { value: 'REJECTED', label: 'Reject' },
          ]}
        />
        <Field label="Notes" optional>
          <textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you check? What must change?" />
        </Field>
        <Checkbox checked={confirmed} onChange={setConfirmed}>
          I have read <Mono>{version.versionId}</Mono> in full and this decision applies to this exact copy.
        </Checkbox>
        <RuleNotice error={action.error} onClose={action.reset} />
      </div>
    </Modal>
  );
}
