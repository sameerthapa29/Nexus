import { BookCopy, CalendarCheck2, ClipboardCheck, Copy, EyeOff, GitFork, Lock, ShieldCheck, Snowflake } from 'lucide-react';
import { api } from '../../api/client';
import { useAsync } from '../../lib/useAsync';
import { fmtDateTime } from '../../lib/format';
import { Card, Loading, Notice, RuleChip, RuleNotice, Stat } from '../../components/ui';

function CellValue({ cell }) {
  if (cell.suppressed) {
    return (
      <span className="inline-flex items-center gap-1 text-neutral-400" title="Between 1 and 2: suppressed so individual clients or projects cannot be identified">
        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="text-xs">Suppressed</span>
      </span>
    );
  }
  return <span className="font-medium text-neutral-900 tnum">{cell.value ?? '–'}</span>;
}

const COLUMNS = [
  ['Direct reuse', (r) => r.knowledgeReuse.directReuse],
  ['Adapted variants', (r) => r.knowledgeReuse.adaptedVariants],
  ['Inspections', (r) => r.inspectionsRecorded],
  ['Bookings confirmed', (r) => r.specialistAllocation.bookingsConfirmed],
  ['Bookings refused', (r) => r.specialistAllocation.bookingsRejected],
  ['Median hours to confirm', (r) => r.specialistAllocation.medianHoursToConfirm],
];

/** UC12: protected management metrics for Directors (BR09). */
export default function MetricsView() {
  const m = useAsync(() => api.metrics(), []);
  if (m.loading) return <Loading />;
  if (m.error) return <RuleNotice error={m.error} />;
  const d = m.data;
  const suppressed = d.regions.reduce((n, r) => n + COLUMNS.filter(([, get]) => get(r).suppressed).length, 0);

  return (
    <div className="space-y-5">
      <Notice
        tone="info"
        icon={ShieldCheck}
        title="Protected view"
        aside={
          <span className="hidden shrink-0 sm:block">
            <RuleChip rule="BR09" />
          </span>
        }
      >
        <ul className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <Snowflake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Frozen snapshot from <time className="tnum">{fmtDateTime(d.snapshotAt)}</time>
          </li>
          <li className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Restricted projects and client-restricted guidance excluded
          </li>
          <li className="flex items-center gap-2">
            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> <span className="tnum">{suppressed}</span> small cell{suppressed === 1 ? '' : 's'} suppressed
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> By region only, never by client or project
          </li>
        </ul>
      </Notice>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Projects reusing knowledge" value={`≈ ${d.totals.directReuse}`} icon={BookCopy} />
        <Stat label="Adapted variants" value={`≈ ${d.totals.adaptedVariants}`} icon={GitFork} />
        <Stat label="Inspections recorded" value={`≈ ${d.totals.inspectionsRecorded}`} icon={ClipboardCheck} />
        <Stat label="Bookings confirmed" value={`≈ ${d.totals.bookingsConfirmed}`} icon={CalendarCheck2} />
        <Stat label="Possible duplicate resources" value={d.totals.duplicateResourceGroups} hint="Exact count" icon={Copy} />
      </div>
      <p className="-mt-2 text-xs text-neutral-500">Activity totals rounded to the {d.totals.rounding.replace(' (activity totals)', '')}.</p>

      <Card title="By region" bodyClassName="p-0" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-neutral-50/70 text-left text-xs font-medium text-neutral-500">
                <th scope="col" className="sticky left-0 bg-neutral-50 px-5 py-2.5 font-medium">
                  Region
                </th>
                {COLUMNS.map(([label]) => (
                  <th key={label} scope="col" className="whitespace-nowrap px-4 py-2.5 text-right font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.regions.map((r) => (
                <tr key={r.region} className="hover:bg-neutral-50/60">
                  <th scope="row" className="sticky left-0 bg-white px-5 py-3 text-left font-medium text-neutral-900">
                    {r.region}
                  </th>
                  {COLUMNS.map(([label, get]) => (
                    <td key={label} className="px-4 py-3 text-right">
                      <CellValue cell={get(r)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card title="Disclosure protections">
          <ul className="space-y-2 text-[13px] text-neutral-700">
            {d.protections.map((p) => (
              <li key={p} className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="How each figure is defined">
          <dl className="space-y-3 text-[13px]">
            {Object.entries(d.definitions).map(([k, v]) => (
              <div key={k}>
                <dt className="font-medium text-neutral-900">{k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())}</dt>
                <dd className="text-neutral-600">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
