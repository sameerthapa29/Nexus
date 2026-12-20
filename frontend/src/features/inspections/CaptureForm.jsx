import { useState } from 'react';
import { BookOpen, CloudDownload, Lock, Save } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { fmtDateTime, uuid } from '../../lib/format';
import { Button, Card, Empty, Field, Mono, Notice, RuleChip, StatusPill } from '../../components/ui';
import SignaturePad from './SignaturePad';
import { newSubmissionId } from './offlineStore';

function Step({ n, title, children, aside }) {
  return (
    <section className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-50 text-xs font-semibold text-accent-700 tnum">{n}</span>
        <h3 className="flex-1 text-[15px] font-semibold">{title}</h3>
        {aside}
      </div>
      <div className="space-y-4 sm:pl-[34px]">{children}</div>
    </section>
  );
}

export default function CaptureForm({ pack, onSave, onViewQueue }) {
  const s = useSession();
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const empty = { target: 'new', guidanceId: '', observations: '', signatory: '', signature: null, signedAt: null };
  const [form, setForm] = useState(empty);
  const [padKey, setPadKey] = useState(0);
  const [saved, setSaved] = useState(null);

  if (!pack) {
    return (
      <Empty icon={CloudDownload} title="Download the field pack first">
        Inspections are recorded against the exact guidance version you followed, so it needs to be on this device before you start.
      </Empty>
    );
  }

  const guidance = pack.guidance.find((g) => g.versionId === form.guidanceId);
  const target = pack.inspections.find((i) => i.inspectionId === form.target);
  const missing = [!form.guidanceId && 'guidance', !form.observations.trim() && 'observations', !form.signatory.trim() && 'signatory name', !form.signature && 'signature'].filter(Boolean);

  const save = () => {
    const submissionId = newSubmissionId();
    const payload = {
      submissionId,
      projectId: s.projectId,
      inspectionId: target ? target.inspectionId : `INS-${s.projectId.replace('PRJ-', '')}-${uuid().slice(0, 8).toUpperCase()}`,
      revisionOf: target ? target.latestSubmissionId : null,
      resourceVersionId: form.guidanceId,
      guidanceVersionAtCapture: { versionId: form.guidanceId, status: guidance?.status || 'UNKNOWN', downloadedAt: pack.downloadedAt },
      observations: form.observations,
      clientSignatureRef: form.signature,
      clientSignatory: form.signatory,
      signedAt: form.signedAt,
      capturedAt: startedAt,
    };
    onSave({
      submissionId,
      payload,
      state: 'QUEUED',
      attempts: 0,
      createdAt: new Date().toISOString(),
      label: { target: target ? `Revision of ${target.inspectionId}` : 'New inspection', guidance: guidance ? `${guidance.versionId} · ${guidance.variant}` : form.guidanceId },
    });
    setForm(empty);
    setPadKey((k) => k + 1);
    setStartedAt(new Date().toISOString());
    setSaved(submissionId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-4">
      {saved && (
        <Notice
          tone="success"
          title={s.offline ? 'Saved on this device' : 'Saved and sending'}
          onClose={() => setSaved(null)}
          aside={
            <Button size="sm" variant="secondary" onClick={onViewQueue}>
              View queue
            </Button>
          }
        >
          Submission <Mono>{saved}</Mono> {s.offline ? 'will sync automatically when you go back online.' : 'is on its way to the server.'}
        </Notice>
      )}

      <Card>
        <div className="space-y-6">
          <Step n={1} title="What are you inspecting?" aside={<RuleChip rule="BR07" compact />}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Inspection">
                <select className="input" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
                  <option value="new">Start a new inspection</option>
                  {pack.inspections.map((i) => (
                    <option key={i.inspectionId} value={i.inspectionId}>
                      Revise {i.inspectionId}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Guidance followed">
                <select className="input" value={form.guidanceId} onChange={(e) => setForm({ ...form, guidanceId: e.target.value })}>
                  <option value="">Choose downloaded guidance…</option>
                  {pack.guidance.map((g) => (
                    <option key={g.versionId} value={g.versionId}>
                      {g.title} · {g.variant} ({g.versionId})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {target && (
              <p className="text-[13px] text-neutral-500">
                Revises <Mono>{target.latestSubmissionId}</Mono>, the latest record when the pack was downloaded. If someone has revised it since, the server flags the clash
                for review rather than overwriting anything.
              </p>
            )}
            {guidance && (
              <details className="group rounded-lg border border-line">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-sm">
                  <BookOpen className="h-4 w-4 text-neutral-400" aria-hidden="true" />
                  <span className="flex-1 font-medium text-neutral-800">Read {guidance.versionId}</span>
                  <StatusPill status={guidance.status} />
                </summary>
                <div className="whitespace-pre-wrap border-t border-line px-3.5 py-3 text-[13px] leading-relaxed text-neutral-700">{guidance.content}</div>
              </details>
            )}
          </Step>

          <Step n={2} title="Observations">
            <Field label="Findings, readings and recommendations">
              <textarea
                className="input"
                rows={5}
                value={form.observations}
                onChange={(e) => setForm({ ...form, observations: e.target.value })}
                placeholder="e.g. Flange F-3 torque within spec. Minor corrosion on bolt B-7, recommend replacement at next shutdown."
              />
            </Field>
          </Step>

          <Step n={3} title="Client representative sign-off" aside={<RuleChip rule="BR08" compact />}>
            <Field label="Signatory name and role">
              <input className="input" autoComplete="off" value={form.signatory} onChange={(e) => setForm({ ...form, signatory: e.target.value })} placeholder="e.g. H. Berg, Nordgas operations" />
            </Field>
            <SignaturePad key={padKey} onChange={(dataUrl) => setForm((f) => ({ ...f, signature: dataUrl, signedAt: dataUrl ? new Date().toISOString() : null }))} />
            <p className="flex items-start gap-1.5 text-[13px] text-neutral-500">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {form.signedAt ? (
                <span>
                  Signed <time className="tnum">{fmtDateTime(form.signedAt)}</time>. Once synced, the signed record can never be edited; corrections become linked revisions.
                </span>
              ) : (
                'Hand the device to the client representative to sign.'
              )}
            </p>
          </Step>
        </div>
      </Card>

      <div className="sticky bottom-[calc(61px+env(safe-area-inset-bottom))] z-10 -mx-4 border-t border-line bg-page/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        <Button size="lg" icon={Save} className="w-full md:w-auto" onClick={save} disabled={missing.length > 0}>
          {s.offline ? 'Save signed inspection to device' : 'Save signed inspection & sync'}
        </Button>
        {missing.length > 0 && <p className="mt-1.5 text-center text-xs text-neutral-500 md:text-left">Still needed: {missing.join(', ')}</p>}
      </div>
    </div>
  );
}
