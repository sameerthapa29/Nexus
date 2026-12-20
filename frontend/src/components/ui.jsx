import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, CircleX, Info, Loader2, Lock, WifiOff, X } from 'lucide-react';
import { RULES, explainError } from '../lib/rules';
import { humanise, initials } from '../lib/format';

export const cx = (...c) => c.filter(Boolean).join(' ');

const BUTTON = {
  primary: 'bg-accent-600 text-white shadow-sm hover:bg-accent-700 active:bg-accent-800 focus-visible:ring-accent-500/30',
  secondary: 'border border-neutral-300 bg-white text-neutral-800 shadow-sm hover:bg-neutral-50 hover:border-neutral-400 focus-visible:ring-neutral-400/30',
  ghost: 'text-neutral-700 hover:bg-neutral-100 focus-visible:ring-neutral-400/30',
  accent: 'text-accent-700 hover:bg-accent-50 focus-visible:ring-accent-500/30',
  danger: 'bg-rose-600 text-white shadow-sm hover:bg-rose-700 focus-visible:ring-rose-500/30',
  caution: 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 focus-visible:ring-amber-500/30',
};

const SIZE = {
  sm: 'min-h-[36px] px-3 text-[13px] gap-1.5 md:min-h-[32px]',
  md: 'min-h-[44px] px-4 text-sm gap-2 md:min-h-[38px]',
  lg: 'min-h-[48px] px-5 text-[15px] gap-2',
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, className, children, disabled, type = 'button', ...props }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex select-none items-center justify-center whitespace-nowrap rounded-lg font-medium transition focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-50',
        SIZE[size],
        BUTTON[variant],
        className
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-neutral-400/30 md:h-9 md:w-9',
        className
      )}
      {...props}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
}

export function Card({ title, description, actions, children, className, bodyClassName, as: Tag = 'section' }) {
  return (
    <Tag className={cx('rounded-xl border border-line bg-white shadow-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pb-0 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-neutral-500">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', title || actions ? 'pt-4' : '', bodyClassName)}>{children}</div>
    </Tag>
  );
}

export function PageHeader({ title, description, actions, rules }) {
  return (
    <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 via-white to-sky-50 p-4 shadow-card sm:p-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold leading-tight text-slate-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600">{description}</p>}
        {rules && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rules.map((r) => (
              <RuleChip key={r} rule={r} />
            ))}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const TONES = {
  success: { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15', dot: 'bg-emerald-500' },
  warning: { pill: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  danger: { pill: 'bg-rose-50 text-rose-700 ring-rose-600/15', dot: 'bg-rose-500' },
  info: { pill: 'bg-sky-50 text-sky-700 ring-sky-600/15', dot: 'bg-sky-500' },
  accent: { pill: 'bg-accent-50 text-accent-700 ring-accent-600/15', dot: 'bg-accent-500' },
  neutral: { pill: 'bg-neutral-100 text-neutral-600 ring-neutral-500/15', dot: 'bg-neutral-400' },
};

export function Pill({ tone = 'neutral', dot = false, icon: Icon, children, className, title }) {
  const t = TONES[tone] || TONES.neutral;
  return (
    <span title={title} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', t.pill, className)}>
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', t.dot)} aria-hidden="true" />}
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** One place that maps every backend status to a calm label and tone. */
export const STATUS = {
  PERMITTED: ['Permitted', 'success'],
  DENIED: ['Denied', 'danger'],
  VERIFICATION_REQUIRED: ['Verification required', 'warning'],
  APPROVED: ['Approved', 'success'],
  IN_REVIEW: ['In review', 'accent'],
  DRAFT: ['Draft', 'neutral'],
  WITHDRAWN: ['Withdrawn', 'danger'],
  SUPERSEDED: ['Superseded', 'neutral'],
  CONFIRMED: ['Confirmed', 'success'],
  PENDING_REAPPROVAL: ['Awaiting client acceptance', 'warning'],
  REJECTED: ['Rejected', 'danger'],
  CANCELLED: ['Cancelled', 'neutral'],
  SUSPENDED: ['Suspended', 'warning'],
  ACCEPTED: ['Accepted', 'success'],
  CONFLICT_REVIEW: ['Conflict review', 'warning'],
  RESOLVED: ['Resolved', 'info'],
  CHANGES_REQUESTED: ['Changes requested', 'warning'],
  QUEUED: ['Queued on device', 'neutral'],
  SENDING: ['Sending', 'accent'],
  DUPLICATE: ['Duplicate · already stored', 'info'],
  REVIEW_REQUIRED: ['Conflict review', 'warning'],
  FAILED: ['Refused', 'danger'],
  GRANTED: ['Reuse granted', 'success'],
  REVOKED: ['Reuse revoked', 'danger'],
  PENDING: ['Pending', 'warning'],
  CONSOLIDATE: ['Consolidated', 'info'],
  ACCEPT_AS_IS: ['Accepted as is', 'info'],
  ESCALATE: ['Escalated', 'warning'],
};

export function StatusPill({ status, className }) {
  if (!status) return null;
  const [label, tone] = STATUS[status] || [humanise(status), 'neutral'];
  return (
    <Pill tone={tone} dot className={className}>
      {label}
    </Pill>
  );
}

/** Business-rule reference with a plain-language tooltip. */
export function RuleChip({ rule, compact = false }) {
  if (!rule) return null;
  const r = RULES[rule];
  return (
    <span
      title={r ? `${rule} · ${r.name}: ${r.summary}` : rule}
      className="inline-flex cursor-help items-center gap-1 whitespace-nowrap rounded-md border border-line bg-white px-1.5 py-0.5 text-[11px] font-medium text-neutral-600"
    >
      <span className="font-mono text-[10.5px] text-neutral-900">{rule}</span>
      {!compact && r && <span className="text-neutral-500">{r.name}</span>}
    </span>
  );
}

export function Mono({ children, className, title }) {
  return (
    <span className={cx('mono break-all text-neutral-700', className)} title={title || (typeof children === 'string' ? children : undefined)}>
      {children}
    </span>
  );
}

export function Avatar({ name, size = 'md', className }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-accent-100 font-semibold text-accent-800',
        size === 'sm' ? 'h-7 w-7 text-[11px]' : size === 'lg' ? 'h-11 w-11 text-sm' : 'h-9 w-9 text-xs',
        className
      )}
    >
      {initials(name)}
    </span>
  );
}

const NOTICE = {
  success: ['border-emerald-200 bg-emerald-50/70 text-emerald-900', CheckCircle2, 'text-emerald-600'],
  warning: ['border-amber-200 bg-amber-50/70 text-amber-900', AlertTriangle, 'text-amber-600'],
  danger: ['border-rose-200 bg-rose-50/70 text-rose-900', CircleX, 'text-rose-600'],
  info: ['border-sky-200 bg-sky-50/70 text-sky-900', Info, 'text-sky-600'],
  neutral: ['border-line bg-neutral-50 text-neutral-800', Info, 'text-neutral-500'],
  offline: ['border-neutral-300 bg-neutral-50 text-neutral-800', WifiOff, 'text-neutral-500'],
};

export function Notice({ tone = 'neutral', title, icon, children, onClose, className, aside, reveal }) {
  const [style, DefaultIcon, iconColor] = NOTICE[tone] || NOTICE.neutral;
  const Icon = icon || DefaultIcon;
  const ref = useRef(null);
  // Bring rejections into view: in long drawers the form's submit button is far from the message.
  useEffect(() => {
    if (reveal && ref.current) ref.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [reveal]);
  return (
    <div ref={ref} role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex scroll-my-4 gap-3 rounded-lg border px-3.5 py-3 text-sm', style, className)}>
      <Icon className={cx('mt-0.5 h-[18px] w-[18px] shrink-0', iconColor)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        {children && <div className={cx('leading-relaxed', title && 'mt-0.5 opacity-90')}>{children}</div>}
      </div>
      {aside}
      {onClose && (
        <button type="button" onClick={onClose} className="-m-1 h-8 w-8 shrink-0 rounded-md p-1.5 opacity-60 hover:bg-black/5 hover:opacity-100" aria-label="Dismiss">
          <X className="h-full w-full" />
        </button>
      )}
    </div>
  );
}

/**
 * A backend rejection explained in plain language: headline, the server's own message, the
 * business rule that blocked it, per-check detail and what to do next. Or a success message.
 */
export function RuleNotice({ error, result, onClose, className }) {
  if (error) {
    const ex = explainError(error);
    const checks = error.details?.checks;
    const reasons = error.details?.reasons;
    const fields = error.details?.fields;
    const tone = error.network ? 'offline' : error.status && error.status < 500 && !error.rule ? 'warning' : 'danger';
    return (
      <Notice
        tone={tone}
        title={ex.title}
        onClose={onClose}
        className={className}
        reveal={error}
        aside={error.rule ? <span className="hidden shrink-0 sm:block"><RuleChip rule={error.rule} /></span> : null}
      >
        {error.message && error.message !== ex.title && <p>{error.message}</p>}
        {checks?.length > 0 && <CheckList checks={checks} className="mt-2" />}
        {!checks && reasons?.length > 0 && (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {fields && (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {Object.entries(fields).map(([k, v]) => (
              <li key={k}>
                <span className="font-medium">{humanise(k)}</span>: {v}
              </li>
            ))}
          </ul>
        )}
        {ex.hint && <p className="mt-1.5 text-[13px] opacity-80">{ex.hint}</p>}
        {error.rule && (
          <p className="mt-2 sm:hidden">
            <RuleChip rule={error.rule} />
          </p>
        )}
      </Notice>
    );
  }
  if (result?.message) {
    return (
      <Notice tone="success" onClose={onClose} className={className}>
        {result.message}
      </Notice>
    );
  }
  return null;
}

export function CheckList({ checks, className }) {
  return (
    <ul className={cx('space-y-1.5', className)}>
      {checks.map((c) => (
        <li key={c.check} className="flex items-start gap-2 text-[13px]">
          {c.passed ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Passed" />
          ) : (
            <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-label="Failed" />
          )}
          <span className="min-w-0">
            <span className="font-medium">{humanise(c.check)}</span>
            <span className="text-neutral-600"> · {c.detail}</span>
            {c.rule && <span className="ml-1 font-mono text-[11px] text-neutral-400">{c.rule}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Spinner({ className }) {
  return <Loader2 className={cx('animate-spin', className || 'h-4 w-4')} aria-hidden="true" />;
}

export function Loading({ label = 'Loading…', className }) {
  return (
    <div className={cx('flex items-center gap-2 py-8 text-sm text-neutral-500', className)} role="status">
      <Spinner /> {label}
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="animate-pulse rounded-lg border border-line p-4">
          <div className="h-3.5 w-2/5 rounded bg-neutral-200" />
          <div className="mt-2.5 h-3 w-3/5 rounded bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon: Icon, title, children, action, className }) {
  return (
    <div className={cx('flex flex-col items-center rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center', className)}>
      {Icon && (
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
      {title && <p className="text-sm font-semibold text-neutral-900">{title}</p>}
      {children && <div className="mt-1 max-w-md text-sm text-neutral-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Explains why a screen is unavailable (no project, access not current, offline…). */
export function Gate({ icon: Icon = Lock, title, children, action }) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <Empty icon={Icon} title={title} action={action}>
        {children}
      </Empty>
    </div>
  );
}

export function Field({ label, hint, error, children, className, htmlFor, optional }) {
  return (
    <div className={cx('block', className)}>
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label}
          {optional && <span className="ml-1 font-normal text-neutral-400">optional</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-[12.5px] leading-snug text-neutral-500">{hint}</p>}
      {error && <p className="mt-1.5 text-[12.5px] text-rose-700">{error}</p>}
    </div>
  );
}

export function Checkbox({ checked, onChange, children, disabled, description, className }) {
  const id = useId();
  return (
    <label htmlFor={id} className={cx('flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm md:min-h-0', disabled && 'cursor-not-allowed opacity-60', className)}>
      <input id={id} type="checkbox" className="check mt-0.5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="text-neutral-800">{children}</span>
        {description && <span className="mt-0.5 block text-[12.5px] text-neutral-500">{description}</span>}
      </span>
    </label>
  );
}

/** Large tappable radio cards, used for decisions with consequences. */
export function ChoiceCards({ options, value, onChange, name, columns = 3 }) {
  return (
    <div className={cx('grid gap-2', columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')} role="radiogroup">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <label
            key={o.value}
            className={cx(
              'flex cursor-pointer flex-col rounded-lg border px-3.5 py-3 text-sm transition',
              active ? 'border-accent-500 bg-accent-50/60 ring-4 ring-accent-500/10' : 'border-neutral-300 bg-white hover:border-neutral-400'
            )}
          >
            <span className="flex items-center gap-2">
              <input type="radio" className="sr-only" name={name} checked={active} onChange={() => onChange(o.value)} />
              <span className={cx('flex h-4 w-4 items-center justify-center rounded-full border', active ? 'border-accent-600' : 'border-neutral-400')}>
                {active && <span className="h-2 w-2 rounded-full bg-accent-600" />}
              </span>
              <span className="font-medium text-neutral-900">{o.label}</span>
            </span>
            {o.description && <span className="mt-1 pl-6 text-[12.5px] text-neutral-500">{o.description}</span>}
          </label>
        );
      })}
    </div>
  );
}

export function Segmented({ options, value, onChange, className, size = 'md' }) {
  return (
    <div className={cx('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-line bg-neutral-100/70 p-0.5 scrollbar-thin', className)} role="tablist">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md font-medium transition',
              size === 'sm' ? 'min-h-[36px] px-2.5 text-[13px] md:min-h-[30px]' : 'min-h-[40px] px-3.5 text-sm md:min-h-[34px]',
              active ? 'bg-white text-neutral-900 shadow-sm ring-1 ring-black/5' : 'text-neutral-500 hover:text-neutral-800'
            )}
          >
            {o.icon && <o.icon className="h-4 w-4" aria-hidden="true" />}
            {o.label}
            {o.count !== undefined && (
              <span className={cx('rounded-full px-1.5 text-[11px] tnum', active ? 'bg-neutral-100 text-neutral-700' : 'bg-neutral-200/70 text-neutral-500')}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function useOverlay(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const prevFocus = document.activeElement;
    requestAnimationFrame(() => ref.current?.focus());
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    };
  }, [open, onClose]);
  return ref;
}

/** Right-side panel on desktop, full-height sheet on phones. */
export function Drawer({ open, onClose, title, subtitle, headerExtra, footer, children, width = 'max-w-2xl' }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 animate-fade-in bg-neutral-900/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx('relative flex h-full w-full animate-slide-in flex-col bg-white shadow-pop outline-none sm:border-l sm:border-line', width)}
      >
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            {subtitle && <div className="mb-1">{subtitle}</div>}
            <h2 className="text-lg font-semibold leading-snug">{title}</h2>
            {headerExtra && <div className="mt-2">{headerExtra}</div>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2 -mt-1" />
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-neutral-50/60 px-5 py-3 pb-safe">{footer}</footer>}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md' }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  const width = size === 'lg' ? 'sm:max-w-3xl' : size === 'xl' ? 'sm:max-w-5xl' : 'sm:max-w-lg';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade-in bg-neutral-900/30" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx('relative flex max-h-[94vh] w-full animate-slide-up flex-col rounded-t-2xl bg-white shadow-pop outline-none sm:rounded-2xl', width)}
      >
        <header className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-snug">{title}</h2>
            {description && <p className="mt-1 text-sm text-neutral-500">{description}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2 -mt-2" />
        </header>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 pb-safe">{footer}</footer>}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- data display */

export function KeyValue({ items, className, columns = 2 }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-3 text-sm', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3', className)}>
      {items
        .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
        .map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[12.5px] text-neutral-500">{k}</dt>
            <dd className="mt-0.5 break-words text-neutral-900">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Stat({ label, value, hint, icon: Icon }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4 shadow-card">
      <div className="flex items-center justify-between gap-2 text-[12.5px] text-neutral-500">
        <span>{label}</span>
        {Icon && <Icon className="h-4 w-4 text-neutral-400" aria-hidden="true" />}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900 tnum">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-neutral-500">{hint}</div>}
    </div>
  );
}

/** A clickable list row with consistent spacing and a chevron. */
export function RowButton({ onClick, active, children, className }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'group flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-neutral-50 focus:outline-none focus-visible:bg-neutral-50',
        active && 'bg-accent-50/50',
        className
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <ChevronRight className="h-4 w-4 shrink-0 text-neutral-300 transition group-hover:text-neutral-500" aria-hidden="true" />
    </button>
  );
}

export function Timeline({ items }) {
  return (
    <ol className="relative ml-1.5 space-y-4 border-l border-line pl-5">
      {items.map((it) => (
        <li key={it.key} className="relative">
          <span className={cx('absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white', it.dot || 'bg-neutral-300')} aria-hidden="true" />
          {it.content}
        </li>
      ))}
    </ol>
  );
}
