import { useMemo, useState } from 'react';
import { ArrowRight, Archive, Gauge, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction } from '../../lib/useAsync';
import { Button, Field, Modal, Mono, Notice, Pill, RuleChip, RuleNotice, StatusPill } from '../../components/ui';

/** UC05: assess the impact of withdrawing an owner's contributions, then request or decide (BR04). */
export default function WithdrawalModal({ open, version, onClose, onDone }) {
  const s = useSession();
  const toast = useToast();
  const owners = useMemo(() => [...new Set(version.contributions.map((c) => c.ownerOrganisationId))], [version]);
  const [owner, setOwner] = useState(owners[0] || '');
  const [reason, setReason] = useState('');
  const [impact, setImpact] = useState(null);
  const assess = useAction();
  const act = useAction();
  const isSteward = s.role === 'KNOWLEDGE_STEWARD';

  const loadImpact = async () => {
    const d = await assess.run(() => api.withdrawalImpact(version.resourceId, owner));
    if (d) setImpact(d);
  };
  const request = async () => {
    const d = await act.run(() => api.requestWithdrawal({ resourceId: version.resourceId, ownerOrganisationId: owner, reason }));
    if (d) {
      setImpact(d.impact);
      toast.push('A Knowledge Steward will review the impact and decide.', { title: 'Withdrawal requested' });
      onDone();
    }
  };
  const decide = async () => {
    const d = await act.run(() => api.decideWithdrawal({ resourceId: version.resourceId, ownerOrganisationId: owner, reason }));
    if (d) {
      setImpact(d.impact);
      toast.push(
        `${d.withdrawnVersions.length ? `Withdrawn: ${d.withdrawnVersions.join(', ')}.` : 'No active versions affected.'} ${d.impact.retainedEvidence.length} completed inspection(s) keep their evidence.`,
        { title: 'Contribution withdrawn' }
      );
      onDone();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Withdraw a contribution"
      description="See exactly what would change before anything is decided. Completed evidence is never deleted."
      footer={
        <>
          <Button variant="secondary" icon={Gauge} onClick={loadImpact} loading={assess.busy} disabled={!owner}>
            Assess impact
          </Button>
          <Button variant="caution" onClick={request} loading={act.busy} disabled={!owner || !reason.trim()}>
            Request withdrawal
          </Button>
          {isSteward && (
            <Button variant="danger" onClick={decide} loading={act.busy} disabled={!owner || !reason.trim() || !impact}>
              Withdraw now
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-2 text-sm text-neutral-500">
          Owners decide how their sections are reused. <RuleChip rule="BR04" />
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Contribution owner">
            <select
              className="input"
              value={owner}
              onChange={(e) => {
                setOwner(e.target.value);
                setImpact(null);
              }}
            >
              {owners.map((o) => (
                <option key={o} value={o}>
                  {s.orgName(o)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reason">
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Partner agreement ended" />
          </Field>
        </div>
        {isSteward && !impact && <Notice tone="neutral">Assess the impact first. Withdrawing is enabled once you have seen it.</Notice>}
        <RuleNotice error={assess.error || act.error} />

        {impact && (
          <div className="grid gap-3 md:grid-cols-3">
            <ImpactBox icon={Archive} title="Versions affected" tone="neutral">
              {impact.affectedVersions.length ? (
                <ul className="space-y-2">
                  {impact.affectedVersions.map((v) => (
                    <li key={v.versionId}>
                      <Mono className="text-neutral-900">{v.versionId}</Mono>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <StatusPill status={v.status} />
                        {v.willBecome !== v.status && (
                          <>
                            <ArrowRight className="h-3 w-3 text-neutral-400" aria-label="becomes" />
                            <StatusPill status={v.willBecome} />
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>None.</p>
              )}
            </ImpactBox>
            <ImpactBox icon={ShieldCheck} title="Evidence kept" tone="success">
              {impact.retainedEvidence.length ? (
                <ul className="space-y-1.5">
                  {impact.retainedEvidence.map((e) => (
                    <li key={e.submissionId}>
                      <Mono className="text-neutral-900">{e.submissionId}</Mono>
                      <span className="block text-xs text-neutral-500">{e.project.label}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No completed inspections rely on these versions.</p>
              )}
            </ImpactBox>
            <ImpactBox icon={Gauge} title="Active use to review" tone="warning">
              {impact.activeUseFlagged.length ? (
                <ul className="space-y-1.5">
                  {impact.activeUseFlagged.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-1.5">
                      <Pill tone="warning">{a.type.replace(/_/g, ' ').toLowerCase()}</Pill>
                      <Mono>{a.id}</Mono>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No current work depends on these versions.</p>
              )}
            </ImpactBox>
          </div>
        )}
      </div>
    </Modal>
  );
}

const BOX = { neutral: 'border-line', success: 'border-emerald-200 bg-emerald-50/40', warning: 'border-amber-200 bg-amber-50/40' };

function ImpactBox({ icon: Icon, title, tone, children }) {
  return (
    <div className={`rounded-lg border p-3.5 text-sm text-neutral-700 ${BOX[tone]}`}>
      <p className="mb-2 flex items-center gap-1.5 font-medium text-neutral-900">
        <Icon className="h-4 w-4 text-neutral-400" aria-hidden="true" /> {title}
      </p>
      {children}
    </div>
  );
}
