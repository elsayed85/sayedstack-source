export type PostThreadVisibility = 'public' | 'private';

export type CreatePostThreadInput = {
  postId: string;
  body: string;
  visibility: PostThreadVisibility;
  website: string;
};

type CreatedOut = { thread: { id: string }; return_key: string | null };
type ProblemDocument = { type?: string; title?: string; detail?: string };

export class AskProblem extends Error {
  status: number;
  type?: string;

  constructor(status: number, problem: ProblemDocument = {}) {
    super(problem.detail || problem.title || 'Ask could not create the thread.');
    this.name = 'AskProblem';
    this.status = status;
    this.type = problem.type;
  }
}

const withoutTrailingSlash = (value: string) => value.replace(/\/+$/, '');

export async function createPostThread(
  fetcher: typeof fetch,
  apiUrl: string,
  input: CreatePostThreadInput,
): Promise<{ threadId: string; returnKey: string }> {
  const response = await fetcher(`${withoutTrailingSlash(apiUrl)}/threads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: input.visibility === 'public' ? 'question' : 'conversation',
      body: input.body,
      post_id: input.postId,
      website: input.website,
    }),
  });

  if (!response.ok) {
    let problem: ProblemDocument = {};
    try {
      problem = (await response.json()) as ProblemDocument;
    } catch {
      // A gateway error may not carry Ask's problem document.
    }
    throw new AskProblem(response.status, problem);
  }

  const created = (await response.json()) as CreatedOut;
  if (!created.return_key) throw new AskProblem(502);
  return { threadId: created.thread.id, returnKey: created.return_key };
}

/** The secret is a fragment: it is available to Ask's browser code but never sent in an HTTP request. */
export function returnLink(askSiteUrl: string, key: string): string {
  return `${withoutTrailingSlash(askSiteUrl)}/t#${encodeURIComponent(key)}`;
}
