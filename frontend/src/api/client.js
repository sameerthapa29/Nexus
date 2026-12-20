/**
 * REST client for the Nexus IWebAPI.
 * The acting person (role switcher) travels in the x-person-id header. When Offline Mode is
 * on, every call fails fast as a network error so the UI behaves exactly as it would in the field.
 */
const BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

let actorId = null;
let offline = false;

export function setActor(id) {
  actorId = id || null;
}
export function setOfflineMode(value) {
  offline = !!value;
}
export class ApiError extends Error {
  constructor(message, { status = 0, code = null, rule = null, details = null, network = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.rule = rule;
    this.details = details;
    this.network = network;
  }
}

export async function request(path, { method = 'GET', query, body, signal } = {}) {
  if (offline) {
    throw new ApiError('Offline mode: the Nexus server is not reachable from this device.', { network: true, code: 'OFFLINE' });
  }
  const url = new URL(BASE + path, window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      signal,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(actorId ? { 'x-person-id': actorId } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(`Cannot reach the Nexus API at ${BASE}. Check your connection or that the backend is running.`, {
      network: true,
      code: 'NETWORK',
    });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data && data.error) || {};
    throw new ApiError(e.message || `Request failed (${res.status})`, { status: res.status, code: e.code, rule: e.rule, details: e.details });
  }
  return data;
}

const post = (path, body) => request(path, { method: 'POST', body: body || {} });
const enc = encodeURIComponent;

export const api = {
  // IAccess / ICorporateLookup
  persons: () => request('/access/persons'),
  organisations: () => request('/access/organisations'),
  myProjects: () => request('/access/projects'),
  checkAccess: (projectId) => request('/access/check', { query: { projectId } }),
  corporateLookup: (personId, projectId) => request('/access/lookup', { query: { personId, projectId } }),
  corporateFeed: (body) => post('/access/corporate-feed', body),
  verifyAccess: (body) => post('/access/verify', body),

  // IKnowledge
  searchVersions: (query) => request('/knowledge/versions', { query }),
  getVersion: (versionId) => request(`/knowledge/versions/${enc(versionId)}`),
  versionStatus: (versionId, at) => request(`/knowledge/versions/${enc(versionId)}/status`, { query: { at } }),
  history: (resourceId) => request(`/knowledge/resources/${enc(resourceId)}/history`),
  submitVersion: (body) => post('/knowledge/versions', body),
  submitDraft: (versionId) => post(`/knowledge/versions/${enc(versionId)}/submit`),
  review: (versionId, body) => post(`/knowledge/versions/${enc(versionId)}/reviews`, body),
  withdrawalImpact: (resourceId, ownerOrganisationId) => request('/knowledge/withdrawals/impact', { query: { resourceId, ownerOrganisationId } }),
  requestWithdrawal: (body) => post('/knowledge/withdrawals/request', body),
  decideWithdrawal: (body) => post('/knowledge/withdrawals/decide', body),

  // IAssignment
  specialists: () => request('/assignments/specialists'),
  bookings: (projectId) => request('/assignments/bookings', { query: { projectId } }),
  createBooking: (body) => post('/assignments/bookings', body),
  modifyBooking: (bookingId, body) => post(`/assignments/bookings/${enc(bookingId)}/modify`, body),
  clientAcceptance: (bookingId, body) => post(`/assignments/bookings/${enc(bookingId)}/client-acceptance`, body),
  suspendBooking: (bookingId, body) => post(`/assignments/bookings/${enc(bookingId)}/suspend`, body),
  reinstateBooking: (bookingId) => post(`/assignments/bookings/${enc(bookingId)}/reinstate`),
  cancelBooking: (bookingId, body) => post(`/assignments/bookings/${enc(bookingId)}/cancel`, body),

  // IInspection
  inspections: (projectId, status) => request('/inspections', { query: { projectId, status } }),
  inspectionChain: (inspectionId) => request(`/inspections/${enc(inspectionId)}/chain`),
  submission: (submissionId) => request(`/inspections/submissions/${enc(submissionId)}`),
  submitInspection: (body) => post('/inspections/submissions', body),
  resolveConflict: (submissionId, body) => post(`/inspections/submissions/${enc(submissionId)}/resolve`, body),

  // IEvidence
  decisions: (projectId, at) => request('/evidence/decisions', { query: { projectId, at } }),
  createDecision: (body) => post('/evidence/decisions', body),
  events: (query) => request('/evidence/events', { query }),
  dossier: (submissionId) => request(`/evidence/inspections/${enc(submissionId)}`),
  metrics: () => request('/evidence/metrics'),
};
