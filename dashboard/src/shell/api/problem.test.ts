import { describe, expect, it } from 'vitest';
import { ApiProblem, describeProblem, fieldErrors, networkProblem, problemFromResponse } from './problem';

const json = (body: unknown, status: number, type = 'application/problem+json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type } });

describe('problemFromResponse', () => {
  it('reads an RFC 9457 document with its extensions', async () => {
    const p = await problemFromResponse(
      json(
        {
          type: 'https://api.sayedstack.com/problems/revision-conflict',
          title: 'The post changed since you loaded it',
          status: 409,
          detail: 'Reload the post, reapply your change, and save again.',
          current_revision: 7,
          request_id: 'req-1',
        },
        409,
      ),
    );
    expect(p).toBeInstanceOf(ApiProblem);
    expect(p.slug).toBe('revision-conflict');
    expect(p.status).toBe(409);
    expect(p.currentRevision).toBe(7);
    expect(p.requestId).toBe('req-1');
  });

  it('keeps the publish checklist of a publish-blocked problem', async () => {
    const check = { code: 'topics-missing', level: 'error', field: 'topic_ids', message: 'Choose a topic.' };
    const p = await problemFromResponse(
      json(
        { type: '…/publish-blocked', title: 'Fix the checklist errors first', status: 422, checks: [check] },
        422,
      ),
    );
    expect(p.checks).toEqual([check]);
  });

  it('turns a non-problem body into a problem named after the status', async () => {
    const p = await problemFromResponse(new Response('<html>Bad gateway</html>', { status: 502 }));
    expect(p.slug).toBe('http-502');
    expect(p.title).toBe('The server answered with an error (502)');
  });
});

describe('fieldErrors', () => {
  it('maps invalid-post errors by field', () => {
    const p = new ApiProblem({
      status: 422,
      type: 'x/invalid-post',
      title: 'The post is not valid',
      errors: [{ field: 'slug', code: 'slug-format', message: 'Use lowercase letters.' }],
    });
    expect(fieldErrors(p)).toEqual({ slug: 'Use lowercase letters.' });
  });

  it('maps request validation errors from their location, without the leading "body"', () => {
    const p = new ApiProblem({
      status: 422,
      type: 'x/validation-error',
      title: 'The request is not valid',
      errors: [{ loc: ['body', 'seo', 'title'], msg: 'String should have at most 2000 characters' }],
    });
    expect(fieldErrors(p)).toEqual({ 'seo.title': 'String should have at most 2000 characters' });
  });
});

describe('describeProblem', () => {
  it('uses the API title and detail, and the request id as a reference', () => {
    const p = new ApiProblem({
      status: 409,
      type: 'x/in-use',
      title: 'Still used by posts',
      detail: 'Move or delete those posts first.',
      request_id: 'abc',
    });
    expect(describeProblem(p)).toEqual({
      title: 'Still used by posts',
      message: 'Move or delete those posts first.',
      reference: 'abc',
    });
  });

  it('explains a network failure in plain words', () => {
    expect(describeProblem(networkProblem(new TypeError('Failed to fetch')))).toEqual({
      title: "Can't reach the server",
      message: 'Check your connection and try again.',
      reference: undefined,
    });
  });

  it('explains a missing permission', () => {
    const p = new ApiProblem({ status: 403, type: 'x/insufficient-scope', title: 'Forbidden' });
    expect(describeProblem(p).title).toBe('Forbidden');
    expect(describeProblem(p).message).toBe("Your account isn't allowed to do this.");
  });
});
