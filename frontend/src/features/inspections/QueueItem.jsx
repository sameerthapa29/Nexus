import { Copy, RotateCw, Send, Trash2, Unplug } from 'lucide-react';
import { fmtDateTime } from '../../lib/format';
import { Button, Mono, Notice, RuleNotice, StatusPill } from '../../components/ui';

const SYNCED = ['ACCEPTED', 'DUPLICATE', 'REVIEW_REQUIRED'];

const RESULT = {
  ACCEPTED: { tone: 'success', title: 'Accepted by the server' },
  DUPLICATE: { tone: 'info', title: 'Already stored · no second record created' },
  REVIEW_REQUIRED: { tone: 'warning', title: 'Stored, and flagged for conflict review' },
};

/** One capture in the device queue, with its sync outcome and safe resend actions (UC09, BR08). */
export default function QueueItem({ item, offline, onSend, onResend, onRemove }) {
  const synced = SYNCED.includes(item.state);
  const result = RESULT[item.state];
  const copy = () => navigator.clipboard?.writeText(item.submissionId).catch(() => {});

  return (
    <li className="rounded-xl border border-line bg-white p-4 shadow-card">
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={item.state} />
            <span className="text-sm font-medium text-neutral-900">{item.label?.target}</span>
          </div>
          <button type="button" onClick={copy} className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-left text-neutral-500 hover:text-neutral-800" title="Copy submission ID">
            <Mono className="text-[12px]">{item.submissionId}</Mono>
            <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>
          <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-[13px] text-neutral-600 sm:grid-cols-2">
            <div>
              <dt className="inline text-neutral-400">Guidance </dt>
              <dd className="inline">{item.label?.guidance}</dd>
            </div>
            <div>
              <dt className="inline text-neutral-400">Signed by </dt>
              <dd className="inline">{item.payload.clientSignatory}</dd>
            </div>
            <div>
              <dt className="inline text-neutral-400">Signed </dt>
              <dd className="inline tnum">{fmtDateTime(item.payload.signedAt)}</dd>
            </div>
            <div>
              <dt className="inline text-neutral-400">Attempts </dt>
              <dd className="inline tnum">
                {item.attempts || 0}
                {item.syncedAt ? ` · synced ${fmtDateTime(item.syncedAt)}` : ''}
              </dd>
            </div>
          </dl>
        </div>
        {item.payload.clientSignatureRef && (
          <img src={item.payload.clientSignatureRef} alt={`Signature of ${item.payload.clientSignatory}`} className="hidden h-14 w-28 shrink-0 rounded-md border border-line bg-white object-contain sm:block" />
        )}
      </div>

      {result && item.response && (
        <Notice tone={result.tone} title={result.title} className="mt-3">
          <p>{item.response.message}</p>
          {item.response.conflictNotes?.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {item.response.conflictNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {item.state === 'REVIEW_REQUIRED' && <p className="mt-1.5 text-[13px] opacity-80">Your signed record is kept exactly as captured. A Project Lead will record a linked resolution.</p>}
        </Notice>
      )}
      {item.lastError && item.state === 'QUEUED' && (
        <Notice tone="warning" icon={Unplug} className="mt-3" title={item.lostReply ? 'Confirmation never arrived' : 'Not sent yet'}>
          {item.lastError}
        </Notice>
      )}
      {item.state === 'FAILED' && item.error && <RuleNotice className="mt-3" error={{ ...item.error, message: item.lastError }} />}

      <div className="mt-3 flex flex-wrap gap-2">
        {item.state === 'QUEUED' && (
          <>
            <Button size="sm" icon={Send} onClick={() => onSend()} disabled={offline}>
              Send now
            </Button>
            <Button size="sm" variant="secondary" icon={Unplug} onClick={() => onSend({ loseResponse: true })} disabled={offline} title="Simulate a sync whose confirmation never reaches the device">
              Send, simulate lost reply
            </Button>
          </>
        )}
        {synced && (
          <Button size="sm" variant="secondary" icon={RotateCw} onClick={onResend} disabled={offline} title="Resend with the same submission ID">
            Resend same submission ID
          </Button>
        )}
        {(synced || item.state === 'FAILED') && (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={onRemove}>
            Remove from device
          </Button>
        )}
      </div>
    </li>
  );
}
