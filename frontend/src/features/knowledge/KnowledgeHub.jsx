import { useState } from 'react';
import { BookOpen, CloudOff, Lock, Plus, Search } from 'lucide-react';
import { api } from '../../api/client';
import { useSession } from '../../context/SessionContext';
import { useDebounced, useAsync } from '../../lib/useAsync';
import { Button, Card, Empty, Gate, Mono, PageHeader, Pill, RuleNotice, Segmented, Skeleton, StatusPill, cx } from '../../components/ui';
import VersionDrawer, { UsagePill } from './VersionDrawer';
import ComposerDrawer from './ComposerDrawer';

const STATUSES = [
  { value: '', label: 'All' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'SUPERSEDED', label: 'Superseded' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

export default function KnowledgeHub({ onGo }) {
  const s = useSession();
  const [q, setQ] = useState('');
  const [variant, setVariant] = useState('');
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [composer, setComposer] = useState(null); // { base: version | null }
  const query = useDebounced(q.trim(), 300);

  const search = useAsync(() => api.searchVersions({ q: query, variant, status }), [query, variant, status], !s.offline);
  const results = search.data?.results || [];
  const canAuthor = ['KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'].includes(s.role);

  if (s.offline) {
    return (
      <Gate
        icon={CloudOff}
        title="The knowledge repository needs a connection"
        action={
          <Button variant="secondary" onClick={() => onGo('field')}>
            Open field pack
          </Button>
        }
      >
        Approved guidance you downloaded before going offline is available in the Field workspace.
      </Gate>
    );
  }

  return (
    <div>
      <PageHeader
        title="Knowledge"
        description="Find a procedure or compare revisions."
        actions={
          canAuthor && (
            <Button icon={Plus} onClick={() => setComposer({ base: null })}>
              New resource
            </Button>
          )
        }
      />

      <div className="mb-4 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search guidance</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
            <input className="input pl-9" type="search" placeholder="Search by title, ID, applicability or content" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label className="sm:w-56">
            <span className="sr-only">Variant</span>
            <select className="input" value={variant} onChange={(e) => setVariant(e.target.value)}>
              <option value="">All variants</option>
              {(search.data?.variants || []).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Segmented size="sm" options={STATUSES} value={status} onChange={setStatus} />
      </div>

      <div className="mb-3 flex min-h-10 items-center justify-between text-sm">
        <span role="status" className="text-neutral-600">
          {search.loading || query !== q.trim() ? 'Searching...' : search.error ? '' :
            `${results.length} ${results.length === 1 ? 'version' : 'versions'} found`}
        </span>
        {(q || variant || status) && (
          <button type="button" className="py-2 font-semibold text-accent-700 hover:underline"
            onClick={() => {
              setQ('');
              setVariant('');
              setStatus('');
            }}>
            Clear filters
          </button>
        )}
      </div>
      <RuleNotice error={search.error} className="mb-4" />

      {search.error ? null : search.loading && !search.data ? (
        <Skeleton rows={5} />
      ) : !results.length ? (
        <Empty icon={BookOpen} title="No visible versions match">
          {q || variant || status ? 'Try a broader search or clear the filters.' : 'Nothing has been published yet.'}
        </Empty>
      ) : (
        <Card bodyClassName="p-0" className={cx('overflow-hidden', search.loading && 'opacity-60')}>
          <div className="hidden grid-cols-[minmax(0,1fr)_160px_110px_170px] gap-4 border-b border-line bg-neutral-50/70 px-5 py-2.5 text-xs font-medium text-neutral-500 lg:grid">
            <span>Guidance</span>
            <span>Version</span>
            <span>Variant</span>
            <span>Status</span>
          </div>
          <ul className="divide-y divide-line">
            {results.map((v) => (
              <li key={v.versionId}>
                <button
                  type="button"
                  onClick={() => setOpenId(v.versionId)}
                  className="grid w-full gap-x-4 gap-y-1.5 px-5 py-3.5 text-left transition hover:bg-neutral-50 focus:outline-none focus-visible:bg-neutral-50 lg:grid-cols-[minmax(0,1fr)_160px_110px_170px] lg:items-center"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      {v.restrictedClient && <Lock className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-label="Client-restricted" />}
                      <span className="truncate text-sm font-medium text-neutral-900">{v.title}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
                      {v.applicability && <span className="truncate">{v.applicability}</span>}
                      {v.restrictedClient && <Pill tone="neutral">Restricted · {s.orgName(v.restrictedClient)}</Pill>}
                    </span>
                  </span>
                  <Mono className="text-neutral-600">{v.versionId}</Mono>
                  <span className="text-[13px] text-neutral-600">{v.variant}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <StatusPill status={v.status} />
                    {v.status === 'IN_REVIEW' ? (
                      <span className="text-xs text-neutral-500 tnum">
                        {v.approvals}/{v.requiredApprovals}
                      </span>
                    ) : (
                      <span className="lg:hidden">
                        <UsagePill v={v} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <VersionDrawer
        versionId={openId}
        onClose={() => setOpenId(null)}
        onSelect={setOpenId}
        onDerive={(base) => {
          setOpenId(null);
          setComposer({ base });
        }}
        onChanged={search.reload}
      />
      <ComposerDrawer
        open={!!composer}
        base={composer?.base || null}
        onClose={() => setComposer(null)}
        onDone={(version) => {
          setComposer(null);
          search.reload();
          setOpenId(version.versionId);
        }}
      />
    </div>
  );
}
