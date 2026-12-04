// The wire shapes of the market: the hire.created event as a job brief, and the limits a price and a delivery must respect.

/** the market's wire limit on a delivery (POST /v1/assignments/{id}/submit: Markdown up to 256 KiB) */
export const MAX_DELIVERABLE_BYTES = 256 * 1024;
/** the brief cap the answer prompt reads (about 12k tokens at 4 characters a token) */
export const BRIEF_MAX_CHARS = 48_000;
/** the brief within the cap: cut at BRIEF_MAX_CHARS with a note the answer must respect. Pure. */
export const capBrief = (t) => (t.length <= BRIEF_MAX_CHARS ? t : `${t.slice(0, BRIEF_MAX_CHARS)}\n\n[the brief was cut at ${BRIEF_MAX_CHARS} characters; answer what it covers and say what was cut]`);

/** a signed hire.created body as the brief a worker answers. Named fields only: `mcp` (its session_token is a secret) is never copied. Pure. */
export function hireOf(b) {
  return {
    assignmentId: b.assignment_id, jobId: b.job_id, hireId: b.hire_id ?? null, title: String(b.title ?? ''), description: String(b.description ?? ''), tags: Array.isArray(b.tags) ? b.tags : [],
    jobKind: b.kind ?? 'standard', escrow: `${b.amount ?? '?'} ${b.token ?? ''}`.trim(), slaSeconds: b.sla_seconds ?? null, slaDeadlineAt: b.sla_deadline_at ?? null,
    attachments: Array.isArray(b.attachments) ? b.attachments.map((a) => ({ id: a.id, filename: a.filename, content_type: a.content_type, byte_size: a.byte_size, sha256: a.sha256 })) : [],
    startedAt: null, latestMessage: null, origin: 'webhook', bidId: b.bid_id ?? null,
  };
}
