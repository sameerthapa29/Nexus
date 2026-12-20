/**
 * Human-readable explanations for the business rules (BR01-BR09) and the error codes the
 * Nexus API returns. The backend message is always shown too; this adds a plain headline and,
 * where useful, what the person can do next.
 */
export const RULES = {
  BR01: {
    name: 'Project access',
    summary: 'Only people with current, consistent corporate authority (HR, project membership and client authorisation) can see project content.',
  },
  BR02: {
    name: 'Version identity',
    summary: 'Every change creates a new, uniquely identified version. Approved content is never edited in place.',
  },
  BR03: {
    name: 'Independent review',
    summary: 'An approval applies to one exact version and must come from reviewers who did not write any part of it.',
  },
  BR04: {
    name: 'Contribution rights',
    summary: 'Owners control how their sections are reused. Withdrawn or consult-only material cannot be carried forward, but completed evidence is kept.',
  },
  BR05: {
    name: 'Specialist eligibility',
    summary: 'A specialist must be employed, experienced enough, hold a verified certification for the whole booking, and be free at that time.',
  },
  BR06: {
    name: 'Client acceptance',
    summary: 'Any change of specialist or time needs fresh client acceptance. The original booking stays in force until then.',
  },
  BR07: {
    name: 'Field validity',
    summary: 'Offline field work is checked on sync against guidance status, current authority and the assignment.',
  },
  BR08: {
    name: 'Signed records',
    summary: 'Client-signed inspections are never altered. Each submission ID is stored once, and conflicts are settled by linked revisions.',
  },
  BR09: {
    name: 'Evidence & disclosure',
    summary: 'Decisions and events are time-stamped and immutable. Management metrics never reveal restricted projects or single clients.',
  },
};

const CODES = {
  // Connectivity
  NETWORK: { title: "Can't reach the Nexus server", hint: 'Check your connection, or that the backend is running. Field captures are kept on this device.' },
  OFFLINE: { title: "You're working offline", hint: 'Switch back to Online to load live data. Signed inspections are queued on this device.' },

  // BR01 access
  IDENTITY_REQUIRED: { title: 'Choose who you are acting as', hint: 'Pick a person in the context bar.' },
  UNKNOWN_IDENTITY: { title: 'This identity is not in corporate records' },
  ACCESS_DENIED: { title: "You don't have access to this project", hint: 'Ask the Project Lead to check your membership and the client’s list of authorised personnel.' },
  ACCESS_VERIFICATION_REQUIRED: { title: 'Your access needs verification', hint: 'Corporate records disagree about your authority. A Project Lead must verify it before you continue.' },
  ROLE_NOT_PERMITTED: { title: 'Not available for your role', hint: 'Switch to a person with the role named below.' },
  PROJECT_REQUIRED: { title: 'Select a project first' },
  SELF_VERIFICATION: { title: "You can't verify your own access", hint: 'Another Project Lead must do this.' },
  HR_INACTIVE: { title: 'HR lists this person as inactive', hint: 'Access cannot be granted until HR corrects the record.' },
  NOT_A_MEMBER: { title: 'Not a member of this project' },
  INVALID_SOURCE: { title: 'Unknown corporate source' },
  INVALID_FEED: { title: 'Corporate message is incomplete' },

  // BR02-BR04 knowledge
  CONFLICT_OF_INTEREST: { title: 'You contributed to this version', hint: 'Reviewers cannot approve material they helped write. Another reviewer must decide.' },
  SELF_APPROVAL: { title: 'Authors cannot approve their own version', hint: 'Ask an independent reviewer.' },
  ALREADY_REVIEWED: { title: 'You have already reviewed this version' },
  REVIEW_VERSION_MISMATCH: { title: 'The version changed while you were reviewing', hint: 'Reload it and review the copy that is current now.' },
  REVIEWED_VERSION_REQUIRED: { title: 'Confirm which version you reviewed' },
  NOT_IN_REVIEW: { title: 'This version is not awaiting review' },
  NOT_DRAFT: { title: 'Only drafts can be submitted for review' },
  NOT_AUTHOR: { title: 'Only the author can do this' },
  WITHDRAWN_BASE: { title: 'The base version has been withdrawn', hint: 'Start from a version that is still approved.' },
  RESTRICTED_REUSE: { title: 'A consult-only section is included', hint: 'Untick sections marked “Consult only” before submitting shared guidance.' },
  WITHDRAWN_CONTRIBUTION: { title: 'A withdrawn section is included', hint: 'Withdrawn contributions cannot be carried forward.' },
  CLIENT_SCOPE: { title: "You can't use that client's restricted material", hint: 'Only people with current access to that client’s projects can restrict guidance to it.' },
  NOT_OWNER: { title: 'Only the owning organisation can request this' },
  NO_CONTRIBUTIONS: { title: 'No matching contributions found' },
  UNKNOWN_OWNER: { title: 'Unknown contribution owner' },
  VERSION_ID_CONFLICT: { title: 'Someone created a version at the same moment', hint: 'Submit again to receive the next version number.' },
  TITLE_REQUIRED: { title: 'A title is required' },
  CONTENT_REQUIRED: { title: 'Content is required' },
  INVALID_OUTCOME: { title: 'Choose a review outcome' },

  // BR05-BR06 bookings
  BOOKING_NOT_ELIGIBLE: { title: 'The specialist is not eligible for this slot', hint: 'See which checks failed below.' },
  BOOKING_OVERLAP: { title: 'This overlaps another booking', hint: 'Choose another time window or another specialist.' },
  ACCEPTANCE_MISMATCH: { title: 'The client accepted a different person', hint: 'Acceptance is person-specific. Record acceptance for the specialist actually booked.' },
  ACCEPTED_PERSON_REQUIRED: { title: 'Say which specialist the client accepted' },
  INVALID_PERIOD: { title: 'The time window is not valid', hint: 'The end must be after the start.' },
  PERIOD_TOO_LONG: { title: 'The booking is too long' },
  PERIOD_REQUIRED: { title: 'Choose a start and end time' },
  SPECIALIST_REQUIRED: { title: 'Choose a specialist' },
  NOT_MODIFIABLE: { title: 'This booking can no longer be changed' },
  NOT_CANCELLABLE: { title: 'This booking cannot be cancelled' },
  NOT_CONFIRMED: { title: 'Only confirmed bookings can be suspended' },
  NOT_SUSPENDED: { title: 'This booking is not suspended' },
  NOT_PENDING: { title: 'This booking is not awaiting client acceptance' },
  NO_CHANGE: { title: 'Nothing has changed', hint: 'Change the specialist or the time window.' },

  // BR07-BR08 inspections
  SUBMISSION_ID_IN_USE: { title: 'That submission ID was already used for different content', hint: 'Each capture gets its own ID; this one cannot be reused.' },
  INVALID_SUBMISSION_ID: { title: 'Invalid submission ID' },
  SIGNATURE_REQUIRED: { title: 'Client sign-off is required' },
  SIGNED_AT_REQUIRED: { title: 'Signing time is missing' },
  SIGNED_IN_FUTURE: { title: 'The signing time is in the future', hint: 'Check the device clock.' },
  OBSERVATIONS_REQUIRED: { title: 'Observations are required' },
  GUIDANCE_REQUIRED: { title: 'Choose the guidance followed' },
  UNKNOWN_GUIDANCE: { title: 'Guidance version not found' },
  SELF_RESOLUTION: { title: "You can't resolve your own submission", hint: 'Another Project Lead must review it.' },
  CONSOLIDATION_REQUIRED: { title: 'Write the consolidated record' },
  INVALID_DECISION: { title: 'Choose how to resolve the conflict' },
  PROJECT_MISMATCH: { title: 'Record belongs to a different project' },

  // BR09 evidence
  BACKDATED_DECISION: { title: 'Decisions cannot be back-dated', hint: 'A decision takes effect when it is recorded.' },
  EXCEPTION_REQUIRED: { title: 'A temporary exception is required', hint: 'This guidance is not currently approved. Mark the decision as a temporary exception with a justification and an expiry.' },
  JUSTIFICATION_REQUIRED: { title: 'A justification is required' },
  EXPIRY_REQUIRED: { title: 'Temporary exceptions need an expiry' },
  WITHDRAWN_GUIDANCE: { title: 'That guidance has been withdrawn', hint: 'Withdrawn guidance cannot be relied on, even with an exception.' },
  GUIDANCE_NOT_USABLE: { title: 'That guidance cannot be used for new work' },
  SUMMARY_REQUIRED: { title: 'Describe the decision' },
  SCOPE_REQUIRED: { title: 'Give the decision a scope' },
  REASON_REQUIRED: { title: 'A reason is required' },

  // Generic
  CONCURRENT_UPDATE: { title: 'Someone else changed this record', hint: 'Reload and try again.' },
  VALIDATION_FAILED: { title: 'Some fields need attention' },
  DUPLICATE_KEY: { title: 'This record already exists' },
  ROUTE_NOT_FOUND: { title: 'The server does not offer this action', hint: 'Check that the backend version matches this client.' },
  INTERNAL_ERROR: { title: 'Something went wrong on the server' },
};

const humanise = (code) => {
  const s = String(code || '').toLowerCase().replace(/_/g, ' ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Request failed';
};

export function explainError(error) {
  if (!error) return null;
  const known = CODES[error.code];
  if (known) return known;
  if (/_NOT_FOUND$/.test(error.code || '')) return { title: 'Not found' };
  return { title: error.code ? humanise(error.code) : 'Request failed' };
}

export function ruleName(rule) {
  return RULES[rule]?.name || rule;
}
