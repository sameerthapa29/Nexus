import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardCheck, CloudDownload, CloudOff, Inbox, PackageCheck, RefreshCw, UploadCloud } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../components/Toast';
import { useAction } from '../../lib/useAsync';
import { fmtRelative } from '../../lib/format';
import { Button, Empty, Gate, PageHeader, Pill, RuleNotice, Segmented, cx } from '../../components/ui';
import CaptureForm from './CaptureForm';
import QueueItem from './QueueItem';
import InspectionRecords from './InspectionRecords';
import { loadPack, loadQueue, savePack, saveQueue } from './offlineStore';

export default function InspectionWorkspace() {
  const s = useSession();
  const toast = useToast();
  const isEngineer = s.role === 'FIELD_ENGINEER';
  const [queue, setQueueState] = useState(() => loadQueue(s.personId));
  const [pack, setPack] = useState(() => (s.projectId ? loadPack(s.personId, s.projectId) : null));
  const [tab, setTab] = useState(isEngineer ? 'capture' : 'records');
  const [recordsKey, setRecordsKey] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const download = useAction();
  const queueRef = useRef(queue);

  const setQueue = useCallback(
    (updater) => {
      setQueueState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        queueRef.current = next;
        saveQueue(s.personId, next);
        return next;
      });
    },
    [s.personId]
  );
  const patchItem = useCallback((submissionId, patch) => setQueue((q) => q.map((i) => (i.submissionId === submissionId ? { ...i, ...patch } : i))), [setQueue]);

  /** Send one queued capture. The same submissionId is always reused, so resending is safe (BR08). */
  const sendItem = useCallback(
    async (item, { loseResponse = false } = {}) => {
      patchItem(item.submissionId, { state: 'SENDING' });
      const attempts = (item.attempts || 0) + 1;
      try {
        const res = await api.submitInspection(item.payload);
        if (loseResponse) {
          patchItem(item.submissionId, {
            state: 'QUEUED',
            attempts,
            lastError: 'The connection dropped before the confirmation arrived (simulated). Did the server store it? Send again to find out. The same submission ID is reused.',
            lostReply: true,
          });
          return null;
        }
        const state = res.result === 'accepted' ? 'ACCEPTED' : res.result === 'duplicate' ? 'DUPLICATE' : 'REVIEW_REQUIRED';
        patchItem(item.submissionId, {
          state,
          attempts,
          syncedAt: new Date().toISOString(),
          lastError: null,
          error: null,
          response: {
            result: res.result,
            message: res.message,
            status: res.record.status,
            conflictNotes: res.record.conflictNotes || [],
            inspectionId: res.record.inspectionId,
          },
        });
        setRecordsKey((k) => k + 1);
        return state;
      } catch (err) {
        if (err.network) patchItem(item.submissionId, { state: 'QUEUED', attempts, lastError: err.message, error: { code: err.code, network: true } });
        else patchItem(item.submissionId, { state: 'FAILED', attempts, lastError: err.message, error: { rule: err.rule, code: err.code, message: err.message, status: err.status } });
        return 'FAILED';
      }
    },
    [patchItem]
  );

  const syncAll = useCallback(async () => {
    const waiting = queueRef.current.filter((i) => i.state === 'QUEUED');
    if (!waiting.length) return;
    setSyncing(true);
    const outcomes = [];
    for (const item of waiting) {
      // Sequential on purpose: field links can be slow and ordering keeps revisions sensible.
      // eslint-disable-next-line no-await-in-loop
      outcomes.push(await sendItem(item));
    }
    setSyncing(false);
    const count = (st) => outcomes.filter((o) => o === st).length;
    const parts = [
      count('ACCEPTED') && `${count('ACCEPTED')} accepted`,
      count('DUPLICATE') && `${count('DUPLICATE')} already stored`,
      count('REVIEW_REQUIRED') && `${count('REVIEW_REQUIRED')} flagged for conflict review`,
      count('FAILED') && `${count('FAILED')} refused`,
    ].filter(Boolean);
    if (parts.length) toast.push(parts.join(' · '), { title: 'Sync complete', tone: count('REVIEW_REQUIRED') || count('FAILED') ? 'warning' : 'success' });
  }, [sendItem, toast]);

  // Reconnecting syncs whatever was captured offline (UC09).
  useEffect(() => {
    if (!s.offline && queueRef.current.some((i) => i.state === 'QUEUED')) syncAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.offline]);

  const downloadPack = async () => {
    const p = await download.run(async () => {
      const [g, ins] = await Promise.all([api.searchVersions({ status: 'APPROVED' }), api.inspections(s.projectId)]);
      const next = {
        downloadedAt: new Date().toISOString(),
        projectId: s.projectId,
        guidance: g.results.map(({ versionId, title, variant, status, content, applicability }) => ({ versionId, title, variant, status, content, applicability })),
        inspections: ins.inspections.map((i) => ({
          inspectionId: i.inspectionId,
          latestSubmissionId: i.latestSubmissionId,
          summary: i.records[0]?.observations?.slice(0, 90) || '',
          latestAt: i.records[0]?.receivedAt,
        })),
      };
      savePack(s.personId, s.projectId, next);
      return next;
    });
    if (p) {
      setPack(p);
      toast.push(`${p.guidance.length} approved guidance versions and ${p.inspections.length} inspections are now on this device.`, { title: 'Field pack saved' });
    }
  };

  if (!s.projectId) return <Gate icon={ClipboardCheck} title="Choose a project">Select a project to capture and review inspections.</Gate>;

  const projectQueue = queue.filter((i) => i.payload.projectId === s.projectId);
  const waiting = projectQueue.filter((i) => i.state === 'QUEUED').length;

  return (
    <div>
      <PageHeader
        title="Field inspections"
        description="Capture against downloaded guidance, get the client representative's sign-off, and sync when you're back in coverage."
        rules={['BR07', 'BR08']}
      />

      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-line bg-white p-4 shadow-card sm:flex-row sm:items-center">
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', pack ? 'bg-emerald-50 text-emerald-600' : 'bg-neutral-100 text-neutral-500')}>
          {pack ? <PackageCheck className="h-5 w-5" /> : <CloudDownload className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-neutral-900">{pack ? 'Field pack on this device' : 'No field pack on this device'}</p>
          <p className="text-[13px] text-neutral-500">
            {pack ? (
              <>
                Downloaded <time className="tnum">{fmtRelative(pack.downloadedAt)}</time> · {pack.guidance.length} guidance version{pack.guidance.length === 1 ? '' : 's'} · {pack.inspections.length} inspection{pack.inspections.length === 1 ? '' : 's'}
              </>
            ) : (
              `Download approved guidance and the inspection list for ${s.projectId} before you lose coverage.`
            )}
          </p>
        </div>
        <Button variant={pack ? 'secondary' : 'primary'} icon={pack ? RefreshCw : CloudDownload} onClick={downloadPack} loading={download.busy} disabled={s.offline || !s.permitted}>
          {pack ? 'Refresh pack' : 'Download pack'}
        </Button>
      </div>
      <RuleNotice error={download.error} onClose={download.reset} className="mb-5" />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'capture', label: 'Capture' },
            { value: 'queue', label: 'Sync queue', count: projectQueue.length },
            { value: 'records', label: 'Project records' },
          ]}
        />
        {tab === 'queue' && (
          <Button icon={UploadCloud} onClick={syncAll} loading={syncing} disabled={s.offline || !waiting}>
            Sync now{waiting ? ` (${waiting})` : ''}
          </Button>
        )}
      </div>

      {tab === 'capture' &&
        (isEngineer ? (
          <CaptureForm
            pack={pack}
            onSave={(item) => {
              setQueue((q) => [item, ...q]);
              if (!s.offline) sendItem(item);
            }}
            onViewQueue={() => setTab('queue')}
          />
        ) : (
          <Gate icon={ClipboardCheck} title="Only Field Engineers capture inspections">
            Switch to <strong>Amira Okafor</strong> (Field Engineer, PRJ-NG-201) to try offline capture, sign-off and sync. Project Leads resolve conflicts under Project records.
          </Gate>
        ))}

      {tab === 'queue' && (
        <div className="space-y-3">
          <p className="text-[13px] text-neutral-500">
            Each capture keeps the submission ID it was given on this device. Sending it again never creates a second record; the server returns the original result instead.
          </p>
          {!projectQueue.length ? (
            <Empty icon={Inbox} title="Nothing captured on this device">
              Signed inspections for {s.projectId} appear here until they reach the server.
            </Empty>
          ) : (
            <ul className="space-y-3">
              {projectQueue.map((item) => (
                <QueueItem
                  key={item.submissionId}
                  item={item}
                  offline={s.offline}
                  onSend={(opts) => sendItem(item, opts)}
                  onResend={() => sendItem({ ...item, state: 'QUEUED' })}
                  onRemove={() => setQueue((q) => q.filter((i) => i.submissionId !== item.submissionId))}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'records' &&
        (s.offline ? (
          <Gate icon={CloudOff} title="Server records need a connection">
            Your own captures are under Sync queue.
          </Gate>
        ) : s.permitted ? (
          <InspectionRecords refreshKey={recordsKey} />
        ) : (
          <Gate title={`Records for ${s.projectId} are hidden`}>Your access to this project is not current.</Gate>
        ))}

      {waiting > 0 && tab !== 'queue' && (
        <button
          type="button"
          onClick={() => setTab('queue')}
          className="mt-5 flex w-full items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-left text-sm text-amber-900"
        >
          <span>
            <strong className="tnum">{waiting}</strong> signed inspection{waiting > 1 ? 's' : ''} waiting to sync {s.offline ? 'when you reconnect' : ''}
          </span>
          <Pill tone="warning">View queue</Pill>
        </button>
      )}
    </div>
  );
}
