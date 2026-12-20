import { useState } from 'react';
import { CheckCircle2, ChevronDown, CircleX, Clock } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useAsync } from '../../lib/useAsync';
import { fmtDateTime, humanise } from '../../lib/format';
import { Card, CheckList, Empty, Loading, Mono, Pill, RuleNotice, StatusPill, Timeline, cx } from '../../components/ui';

/**
 * UC11: what information was available, who authorised its use and whether the engineer was
 * qualified, reconstructed for the moment the inspection was signed (BR09).
 */
export default function DossierView({ submissionId }) {
  const s = useSession();
  const d = useAsync(() => api.dossier(submissionId), [submissionId]);
  if (d.loading) return <Loading label="Reconstructing evidence…" />;
  if (d.error) return <RuleNotice error={d.error} />;
  const x = d.data;
  const f = x.findings;
  const signedAt = new Date(x.at);

  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-col gap-1 rounded-xl border border-line bg-neutral-50 p-4 sm:flex-row sm:items-center sm:gap-4">
        <Clock className="hidden h-5 w-5 text-neutral-400 sm:block" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Evidence as at</p>
          <p className="text-lg font-semibold text-neutral-900 tnum">{fmtDateTime(x.at)}</p>
        </div>
        <div className="text-[13px] text-neutral-600 sm:text-right">
          <Mono>{x.record.submissionId}</Mono>
          <p>
            {x.record.inspectionId} · signed by {x.record.clientSignatory || 'n/a'}
          </p>
        </div>
      </div>

      <ul className="grid gap-2.5 sm:grid-cols-2">
        <Finding
          ok={f.guidanceApprovedAtTime}
          label={`Guidance ${x.record.resourceVersionId} was approved`}
          detail={`Then: ${humanise(f.guidanceStatusAtTime || 'unknown')} · now: ${f.guidanceStatusNow ? humanise(f.guidanceStatusNow) : 'not visible to you'}`}
        />
        <Finding
          ok={f.temporaryExceptionInForce}
          neutral={f.guidanceApprovedAtTime && !f.temporaryExceptionInForce}
          label={f.temporaryExceptionInForce ? 'A temporary exception was in force' : 'No temporary exception'}
          detail={
            f.temporaryExceptionInForce
              ? x.decisionsInForce
                  .filter((dec) => dec.isTemporaryException)
                  .map((dec) => dec.decisionId)
                  .join(', ')
              : f.guidanceApprovedAtTime
                ? 'None was needed.'
                : 'None recorded.'
          }
        />
        <Finding
          ok={f.engineerCertifiedAtTime}
          label={`${x.engineer?.name || 'The engineer'} was certified`}
          detail={x.certifications.filter((c) => c.validAtTime).map((c) => c.title).join(', ') || 'No valid certification at the time.'}
        />
        <Finding ok={f.assignmentValidAtTime} label="The assignment was valid" detail={`${humanise(x.assignment.status)}: ${x.assignment.reason}`} />
      </ul>

      {x.guidance && (
        <Card title={x.guidance.title} description={`${x.guidance.versionId} · ${x.guidance.variant}`}>
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="eyebrow mb-3">Status history</h4>
              <Timeline
                items={x.guidance.statusHistory.map((h) => {
                  const after = new Date(h.at) > signedAt;
                  return {
                    key: `${h.status}-${h.at}`,
                    dot: after ? 'bg-neutral-200' : 'bg-neutral-400',
                    content: (
                      <div className={cx(after && 'opacity-50')}>
                        <StatusPill status={h.status} /> <time className="ml-1 text-xs text-neutral-500 tnum">{fmtDateTime(h.at)}</time>
                        {after && <span className="ml-1 text-xs text-neutral-500">after signing</span>}
                      </div>
                    ),
                  };
                })}
              />
            </div>
            <div>
              <h4 className="eyebrow mb-3">Approvals before signing</h4>
              {x.guidance.reviewsBeforeSigning.length ? (
                <ul className="space-y-2">
                  {x.guidance.reviewsBeforeSigning.map((r) => (
                    <li key={`${r.reviewerId}-${r.reviewedAt}`} className="flex flex-wrap items-center gap-2">
                      <StatusPill status={r.outcome} />
                      <span>{s.personName(r.reviewerId)}</span>
                      <time className="text-xs text-neutral-500 tnum">{fmtDateTime(r.reviewedAt)}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-neutral-500">None.</p>
              )}
            </div>
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <h4 className="eyebrow mb-2">Contributions (ownership at the time)</h4>
            <ul className="space-y-1.5">
              {x.guidance.contributions.map((c) => (
                <li key={c.contributionId} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-neutral-900">{c.section || 'Whole document'}</span>
                  <span className="text-xs text-neutral-500">· {s.orgName(c.ownerOrganisationId)}</span>
                  {c.restrictedReuse && <Pill tone="warning">Consult only</Pill>}
                  {c.withdrawnAfterSigning && <Pill tone="info">Withdrawn after signing</Pill>}
                  {c.withdrawn && !c.withdrawnAfterSigning && <Pill tone="danger">Withdrawn</Pill>}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}

      <Card title="Decisions & exceptions in force at signing">
        {x.decisionsInForce.length ? (
          <ul className="space-y-2.5">
            {x.decisionsInForce.map((dec) => (
              <li key={dec.decisionId} className="rounded-lg border border-line p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Mono className="text-neutral-900">{dec.decisionId}</Mono>
                  {dec.isTemporaryException && <Pill tone="warning">Temporary exception</Pill>}
                  <span className="text-xs text-neutral-500">by {s.personName(dec.authorisedBy)}</span>
                </div>
                <p className="mt-1.5 text-neutral-800">{dec.summary}</p>
                <p className="mt-1 text-xs text-neutral-500 tnum">
                  Effective {fmtDateTime(dec.effectiveAt)}
                  {dec.expiresAt ? ` until ${fmtDateTime(dec.expiresAt)}` : ''} · recorded {fmtDateTime(dec.recordedAt)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-neutral-500">No decisions were in force.</p>
        )}
      </Card>

      <Card title="Inspection chain">
        <ul className="divide-y divide-line">
          {x.chain.map((r) => (
            <li key={r.submissionId} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 py-2.5">
              <StatusPill status={r.status} />
              <Mono className="text-neutral-900">{r.submissionId}</Mono>
              {r.revisionOf && <span className="text-xs text-neutral-500">revises {r.revisionOf}</span>}
              {r.hasClientSignature && <Pill tone="neutral">Client-signed</Pill>}
              <span className="basis-full text-xs text-neutral-500 sm:ml-auto sm:basis-auto tnum">
                {s.personName(r.engineerId)} · {fmtDateTime(r.receivedAt)}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Audit trail for these records">
        <EventList events={x.events} />
      </Card>
    </div>
  );
}

function Finding({ ok, neutral, label, detail }) {
  const tone = neutral ? 'border-line bg-white' : ok ? 'border-emerald-200 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/50';
  return (
    <li className={cx('flex items-start gap-2.5 rounded-lg border p-3.5', tone)}>
      {neutral ? (
        <CheckCircle2 className="mt-0.5 h-[18px] w-[18px] shrink-0 text-neutral-300" aria-hidden="true" />
      ) : ok ? (
        <CheckCircle2 className="mt-0.5 h-[18px] w-[18px] shrink-0 text-emerald-600" aria-label="Yes" />
      ) : (
        <CircleX className="mt-0.5 h-[18px] w-[18px] shrink-0 text-rose-600" aria-label="No" />
      )}
      <span className="min-w-0">
        <span className="font-medium text-neutral-900">{label}</span>
        {detail && <span className="mt-0.5 block text-[13px] text-neutral-600">{detail}</span>}
      </span>
    </li>
  );
}

/* --------------------------------------------------------------- audit events */

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ID = /^(SUB|INS|BKG|DEC|RES|PRJ|P|ORG|CON|EVT)-/;

/** Render any metadata value as readable text: dates, IDs, lists, checks, nested objects. */
function MetaValue({ value, depth = 0 }) {
  if (value === null || value === undefined || value === '') return <span className="text-neutral-400">–</span>;
  if (typeof value === 'boolean') return <span>{value ? 'Yes' : 'No'}</span>;
  if (typeof value === 'number') return <span className="tnum">{value}</span>;
  if (typeof value === 'string') {
    if (ISO.test(value)) return <time className="tnum">{fmtDateTime(value)}</time>;
    if (ID.test(value) || /^[A-Z_]{4,}$/.test(value)) return ID.test(value) ? <Mono>{value}</Mono> : <span>{humanise(value)}</span>;
    return <span>{value}</span>;
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-neutral-400">None</span>;
    if (value.every((v) => v && typeof v === 'object' && 'check' in v && 'passed' in v)) return <CheckList checks={value} />;
    if (value.every((v) => typeof v !== 'object' || v === null)) {
      return (
        <span>
          {value.map((v, i) => (
            <span key={i}>
              {i > 0 && ', '}
              <MetaValue value={v} depth={depth + 1} />
            </span>
          ))}
        </span>
      );
    }
    return (
      <ul className="space-y-1">
        {value.map((v, i) => (
          <li key={i} className="rounded border border-line px-2 py-1">
            <MetaValue value={v} depth={depth + 1} />
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === 'object') {
    if (depth > 2) return <span className="text-neutral-500">{Object.keys(value).length} fields</span>;
    return <MetaList data={value} depth={depth + 1} />;
  }
  return <span>{String(value)}</span>;
}

function MetaList({ data, depth = 0 }) {
  const entries = Object.entries(data).filter(([k]) => !k.startsWith('_'));
  return (
    <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(110px,max-content)_1fr]">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-neutral-500">{humanise(k.replace(/([a-z])([A-Z])/g, '$1 $2'))}</dt>
          <dd className="min-w-0 break-words text-neutral-800">
            <MetaValue value={v} depth={depth} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

const ACTION_DOT = (a) => (/DENIED|REJECTED|WITHDRAWN|FAILED/.test(a) ? 'bg-rose-500' : /REQUIRED|SUSPENDED|EXCEPTION|DUPLICATE|REQUESTED/.test(a) ? 'bg-amber-500' : 'bg-neutral-300');

export function EventList({ events }) {
  const s = useSession();
  if (!events.length) return <Empty title="No events" />;
  return (
    <Timeline
      items={events.map((e) => ({
        key: e.eventId,
        dot: ACTION_DOT(e.action),
        content: <EventItem event={e} actor={s.personName(e.actorId)} />,
      }))}
    />
  );
}

function EventItem({ event: e, actor }) {
  const [open, setOpen] = useState(false);
  const hasMeta = e.metadata && Object.keys(e.metadata).length > 0;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium text-neutral-900">{humanise(e.action)}</span>
        {e.subjectId && <Mono className="text-neutral-500">{e.subjectId}</Mono>}
      </div>
      <p className="text-xs text-neutral-500">
        <time className="tnum">{fmtDateTime(e.eventTime)}</time> · {actor}
        {e.projectId ? ` · ${e.projectId}` : ''}
      </p>
      {hasMeta && (
        <>
          <button type="button" onClick={() => setOpen(!open)} className="mt-1 inline-flex min-h-[32px] items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-800" aria-expanded={open}>
            <ChevronDown className={cx('h-3.5 w-3.5 transition', open && 'rotate-180')} aria-hidden="true" /> {open ? 'Hide details' : 'Details'}
          </button>
          {open && (
            <div className="mt-1 rounded-lg border border-line bg-neutral-50/60 p-3 text-[13px]">
              <MetaList data={e.metadata} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
