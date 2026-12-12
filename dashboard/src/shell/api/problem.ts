/**
 * RFC 9457 problem details as the dashboard sees them. Every error a person sees goes through
 * `describeProblem`, so messages come from the API's own words, never "Something went wrong".
 */
export type FieldError = {
  field?: string;
  loc?: (string | number)[];
  code?: string;
  message?: string;
  msg?: string;
};
export type Check = { code: string; level: 'error' | 'warning'; field: string; message: string };

export type ProblemDocument = {
  type: string;
  title: string;
  status: number;
  detail?: string | null;
  request_id?: string | null;
  errors?: FieldError[];
  checks?: Check[];
  current_revision?: number;
  [extension: string]: unknown;
};

export class ApiProblem extends Error {
  override readonly name = 'ApiProblem';
  readonly status: number;
  readonly type: string;
  readonly slug: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly requestId: string | undefined;
  readonly errors: FieldError[];
  readonly checks: Check[];
  readonly currentRevision: number | undefined;
  readonly document: ProblemDocument;

  constructor(doc: ProblemDocument, options?: { cause?: unknown }) {
    super(doc.detail ? `${doc.title}: ${doc.detail}` : doc.title, options);
    this.document = doc;
    this.status = doc.status;
    this.type = doc.type;
    this.slug = doc.type.split('/').pop() ?? doc.type;
    this.title = doc.title;
    this.detail = doc.detail ?? undefined;
    this.requestId = doc.request_id ?? undefined;
    this.errors = Array.isArray(doc.errors) ? doc.errors : [];
    this.checks = Array.isArray(doc.checks) ? doc.checks : [];
    this.currentRevision = typeof doc.current_revision === 'number' ? doc.current_revision : undefined;
  }
}

function isProblemDocument(body: unknown): body is ProblemDocument {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return typeof b.type === 'string' && typeof b.title === 'string' && typeof b.status === 'number';
}

/** A problem from an already parsed error body, or one named after the status when it isn't RFC 9457. */
export function problemFromBody(body: unknown, status: number): ApiProblem {
  if (isProblemDocument(body)) return new ApiProblem(body);
  return new ApiProblem({
    type: `http-${status}`,
    title: `The server answered with an error (${status})`,
    status,
  });
}

export async function problemFromResponse(response: Response): Promise<ApiProblem> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return problemFromBody(body, response.status);
}

export function networkProblem(cause: unknown): ApiProblem {
  return new ApiProblem({ type: 'network-error', title: "Can't reach the server", status: 0 }, { cause });
}

export function signedOutProblem(): ApiProblem {
  return new ApiProblem({ type: 'signed-out', title: 'Your session has ended', status: 401 });
}

/** Field errors keyed by dotted field path (`seo.title`), from either kind of 422 the API sends. */
export function fieldErrors(problem: ApiProblem): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of problem.errors) {
    const field = e.field ?? e.loc?.filter((part, i) => !(i === 0 && part === 'body')).join('.');
    const message = e.message ?? e.msg;
    if (field && message && !(field in out)) out[field] = message;
  }
  return out;
}

const FALLBACK_MESSAGES: Record<string, string> = {
  'network-error': 'Check your connection and try again.',
  'signed-out': 'Sign in again to continue. Your unsaved changes are kept.',
};

export function describeProblem(problem: ApiProblem): { title: string; message: string; reference?: string } {
  let message = problem.detail ?? FALLBACK_MESSAGES[problem.slug];
  if (!message) {
    if (problem.status === 403) message = "Your account isn't allowed to do this.";
    else if (problem.status === 429) message = 'Too many requests. Wait a moment and try again.';
    else if (problem.status >= 500) message = 'The server had a problem. Try again in a moment.';
    else message = '';
  }
  return { title: problem.title, message, reference: problem.requestId };
}
