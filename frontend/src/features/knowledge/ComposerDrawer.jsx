import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction } from '../../lib/useAsync';
import { Button, Checkbox, Drawer, Field, Mono, Notice, Pill, RuleChip, RuleNotice, cx } from '../../components/ui';

/** UC03: submit a new resource, correction, translation or regional variant (BR02, BR04). */
export default function ComposerDrawer({ open, base, onClose, onDone }) {
  // The submit button lives in the drawer footer and targets the form by id.
  const [meta, setMeta] = useState({ busy: false, draft: false });
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      subtitle={base ? <span className="text-xs text-neutral-500">Deriving from <Mono>{base.versionId}</Mono></span> : null}
      title={base ? 'New revision or variant' : 'New knowledge resource'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="composer-form" loading={meta.busy}>
            {meta.draft ? 'Save draft' : 'Submit for review'}
          </Button>
        </>
      }
    >
      {open && <ComposerForm key={base?.versionId || 'new'} base={base} onDone={onDone} onMeta={setMeta} />}
    </Drawer>
  );
}

function ComposerForm({ base, onDone, onMeta }) {
  const s = useSession();
  const toast = useToast();
  const [form, setForm] = useState({
    title: base?.title || '',
    variant: base?.variant || 'BASE',
    applicability: base?.applicability || '',
    content: base?.content || '',
    restrictedClient: base?.restrictedClient || '',
    requiredApprovals: base?.requiredApprovals || 1,
    draft: false,
  });
  const [excluded, setExcluded] = useState(() => (base?.contributions || []).filter((c) => c.withdrawn).map((c) => c.contributionId));
  const [added, setAdded] = useState([]);
  const action = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const clients = s.organisations.filter((o) => o.type === 'CLIENT');

  useEffect(() => onMeta({ busy: action.busy, draft: form.draft }), [action.busy, form.draft, onMeta]);

  const carried = (base?.contributions || []).filter((c) => !excluded.includes(c.contributionId));
  const consultOnlyCarried = !form.restrictedClient && carried.some((c) => c.restrictedReuse);
  const toggle = (id) => setExcluded((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const patchAdded = (i, patch) => setAdded(added.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const submit = async (e) => {
    e.preventDefault();
    const data = await action.run(() =>
      api.submitVersion({
        resourceId: base?.resourceId,
        basedOnVersionId: base?.versionId,
        title: form.title,
        variant: form.variant,
        applicability: form.applicability,
        content: form.content,
        restrictedClient: form.restrictedClient || null,
        requiredApprovals: Number(form.requiredApprovals),
        draft: form.draft,
        excludeContributionIds: excluded,
        contributions: added.filter((c) => c.ownerOrganisationId),
      })
    );
    if (data) {
      toast.push(`${data.version.versionId} created${form.draft ? ' as a draft' : ' and sent for review'}. ${base ? `${base.versionId} is unchanged.` : ''}`, {
        title: form.draft ? 'Draft saved' : 'Submitted for review',
      });
      onDone(data.version);
    }
  };

  return (
    <form id="composer-form" onSubmit={submit} className="space-y-6">
      <Notice tone="neutral">
        A new, uniquely numbered version is created{base ? ` and ${base.versionId} stays exactly as it is` : ''}. Withdrawn or consult-only sections cannot be carried into shared guidance.
        <span className="mt-2 flex flex-wrap gap-1.5">
          <RuleChip rule="BR02" />
          <RuleChip rule="BR04" />
        </span>
      </Notice>

      <section className="space-y-4">
        <Field label="Title">
          <input className="input" value={form.title} onChange={set('title')} required={!base} placeholder="e.g. Flange inspection procedure" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Variant" hint="BASE, a language, or a regional or installation variant">
            <input className="input" value={form.variant} onChange={set('variant')} />
          </Field>
          <Field label="Applicability" optional>
            <input className="input" value={form.applicability} onChange={set('applicability')} placeholder="Installations, regions, conditions" />
          </Field>
          <Field label="Visibility" hint="Restricted guidance is invisible to anyone without current access to that client.">
            <select className="input" value={form.restrictedClient} onChange={set('restrictedClient')}>
              <option value="">Shared guidance (not restricted)</option>
              {clients.map((c) => (
                <option key={c.organisationId} value={c.organisationId}>
                  Restricted to {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Independent approvals required">
            <select className="input" value={form.requiredApprovals} onChange={set('requiredApprovals')}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Content">
          <textarea className="input font-mono text-[13px]" rows={9} value={form.content} onChange={set('content')} required />
        </Field>
      </section>

      {base?.contributions?.length > 0 && (
        <section>
          <h3 className="label">Sections carried forward from {base.versionId}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {base.contributions.map((c) => {
              const included = !excluded.includes(c.contributionId);
              return (
                <li key={c.contributionId} className={cx('px-3.5', !included && 'bg-neutral-50')}>
                  <Checkbox checked={included} disabled={c.withdrawn} onChange={() => toggle(c.contributionId)} description={s.orgName(c.ownerOrganisationId)}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className={cx(!included && 'text-neutral-500 line-through')}>{c.section || c.contributionId}</span>
                      {c.restrictedReuse && <Pill tone="warning">Consult only</Pill>}
                      {c.withdrawn && <Pill tone="danger">Withdrawn · excluded</Pill>}
                    </span>
                  </Checkbox>
                </li>
              );
            })}
          </ul>
          {consultOnlyCarried && (
            <Notice tone="warning" className="mt-3">
              A consult-only section is still ticked. Shared guidance cannot reuse it, so the server will refuse this unless you untick it or restrict the version to that client.
            </Notice>
          )}
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="label mb-0">New sections in this version</h3>
          <Button size="sm" variant="accent" icon={Plus} onClick={() => setAdded([...added, { ownerOrganisationId: s.person?.organisationId || '', section: '', restrictedReuse: false }])}>
            Add section
          </Button>
        </div>
        {added.length === 0 ? (
          <p className="text-[13px] text-neutral-500">
            {base ? 'Optional.' : 'If you add none, you are recorded as owner of the whole document.'} Add a section when another organisation contributed it.
          </p>
        ) : (
          <div className="space-y-2">
            {added.map((c, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
                <select className="input" aria-label="Owner" value={c.ownerOrganisationId} onChange={(e) => patchAdded(i, { ownerOrganisationId: e.target.value })}>
                  {s.organisations.map((o) => (
                    <option key={o.organisationId} value={o.organisationId}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <input className="input" aria-label="Section" placeholder="Section, e.g. 5.3 Bolt torque" value={c.section} onChange={(e) => patchAdded(i, { section: e.target.value })} />
                <div className="flex items-center justify-between gap-2">
                  <Checkbox checked={c.restrictedReuse} onChange={(v) => patchAdded(i, { restrictedReuse: v })}>
                    Consult only
                  </Checkbox>
                  <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove section" onClick={() => setAdded(added.filter((_, j) => j !== i))} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="rounded-lg border border-line px-3.5">
        <Checkbox checked={form.draft} onChange={(v) => setForm({ ...form, draft: v })} description="Keep working on it and submit for review later.">
          Save as draft
        </Checkbox>
      </div>
      <RuleNotice error={action.error} onClose={action.reset} />
    </form>
  );
}
