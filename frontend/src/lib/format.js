export const ROLE_LABELS = {
  PROJECT_USER: 'Project User',
  PROJECT_LEAD: 'Project Lead',
  KNOWLEDGE_AUTHOR: 'Knowledge Author',
  KNOWLEDGE_REVIEWER: 'Knowledge Reviewer',
  KNOWLEDGE_STEWARD: 'Knowledge Steward',
  FIELD_ENGINEER: 'Field Engineer',
  DIRECTOR: 'Director',
};

export const ROLE_ORDER = Object.keys(ROLE_LABELS);

const valid = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function fmtDateTime(value) {
  const d = valid(value);
  if (!d) return '–';
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtDate(value) {
  const d = valid(value);
  if (!d) return '–';
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDay(value) {
  const d = valid(value);
  if (!d) return '–';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short' });
}

export function fmtTime(value) {
  const d = valid(value);
  if (!d) return '–';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** "Tue 09 Dec, 09:00 – 13:00" or across days "Tue 09 Dec 09:00 → Thu 11 Dec 17:00". */
export function fmtRange(start, end) {
  const a = valid(start);
  const b = valid(end);
  if (!a || !b) return '–';
  if (a.toDateString() === b.toDateString()) return `${fmtDay(a)}, ${fmtTime(a)} – ${fmtTime(b)}`;
  return `${fmtDay(a)} ${fmtTime(a)} → ${fmtDay(b)} ${fmtTime(b)}`;
}

export function fmtRelative(value) {
  const d = valid(value);
  if (!d) return '–';
  const diff = (d.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 45) return rtf.format(Math.round(diff / 86400), 'day');
  return fmtDate(d);
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(value) {
  const d = valid(value);
  if (!d) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value) {
  const d = valid(value);
  return d ? d.toISOString() : undefined;
}

export function daysUntil(value) {
  return Math.round((new Date(value).getTime() - Date.now()) / 86400000);
}

export function hoursBetween(a, b) {
  return Math.round(((new Date(b) - new Date(a)) / 3600000) * 10) / 10;
}

export function shortId(id) {
  if (!id) return '';
  return id.length > 22 ? `${id.slice(0, 12)}…${id.slice(-6)}` : id;
}

export function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function humanise(value) {
  const s = String(value || '').toLowerCase().replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Device-generated unique id (works on plain-http LAN addresses where randomUUID is unavailable). */
export function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
