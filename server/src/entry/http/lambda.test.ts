import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { account, invite, PASSWORD, world, type World } from '../../usecases/fixtures.ts';
import { makeHandler, type FunctionUrlEvent, type LogLine } from './lambda.ts';
import { MAX_BODY_BYTES } from './router.ts';

const ORIGIN = 'https://app.example';
process.env.WEB_ORIGIN = ORIGIN;

type Call = { method: string; path: string; body?: unknown; token?: string; origin?: string; query?: string };

const event = ({ method, path, body, token, origin, query }: Call): FunctionUrlEvent => ({
  rawPath: path,
  rawQueryString: query ?? '',
  headers: {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(origin ? { Origin: origin } : {}),
  },
  body: body === undefined ? undefined : JSON.stringify(body),
  requestContext: { http: { method }, requestId: 'req-1' },
});

function server(deps: World) {
  const lines: LogLine[] = [];
  const handler = makeHandler(deps, (line) => {
    lines.push(line);
  });
  const call = async (input: Call) => {
    const result = await handler(event(input));
    return { status: result.statusCode, headers: result.headers, body: JSON.parse(result.body) as Record<string, unknown> };
  };
  return { call, lines };
}

describe('given the function URL handler', () => {
  it('signing_up_then_reading_the_profile_works_over_http', async () => {
    // Given
    const deps = world();
    const { call } = server(deps);
    const code = await invite(deps);
    const signedUp = await call({ method: 'POST', path: '/v1/auth/signup', body: { inviteCode: code, username: 'trung', password: PASSWORD, displayName: 'Trung', deviceName: 'Pixel', lang: 'vi' } });

    // When
    const profile = await call({ method: 'GET', path: '/v1/profile', token: String(signedUp.body.token) });

    // Then
    assert.equal(signedUp.status, 200);
    assert.equal(profile.status, 200);
    assert.equal(profile.body.displayName, 'Trung');
  });

  it('a_wrong_password_is_401_with_its_code', async () => {
    // Given
    const deps = world();
    await account(deps);
    const { call } = server(deps);

    // When
    const result = await call({ method: 'POST', path: '/v1/auth/login', body: { username: 'trung', password: 'not it, not it', deviceName: 'Pixel' } });

    // Then
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { error: 'badLogin' });
  });

  it('no_token_is_401_and_an_unknown_route_is_404', async () => {
    const { call } = server(world());

    const [noToken, unknown] = await Promise.all([
      call({ method: 'GET', path: '/v1/profile' }),
      call({ method: 'GET', path: '/v1/nothing' }),
    ]);

    assert.equal(noToken.status, 401);
    assert.equal(unknown.status, 404);
  });

  it('a_body_over_64_kb_is_413_before_anything_runs', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const { call, lines } = server(deps);

    // When
    const result = await call({ method: 'POST', path: '/v1/events', token, body: { padding: 'x'.repeat(MAX_BODY_BYTES) } });

    // Then
    assert.equal(result.status, 413);
    assert.equal(lines[0]?.error, 'tooLarge');
  });

  it('broken_json_is_400', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const handler = makeHandler(deps, () => undefined);

    // When
    const result = await handler({ ...event({ method: 'PUT', path: '/v1/profile', token }), body: '{not json' });

    // Then
    assert.equal(result.statusCode, 400);
  });

  it('the_query_string_reaches_the_use_case', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const { call } = server(deps);

    // When
    const result = await call({ method: 'GET', path: '/v1/events', token, query: 'after=abc' });

    // Then
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'badRequest');
  });

  it('the_card_id_in_the_path_must_match_the_body', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const { call } = server(deps);
    const card = { id: 'mine-abc123', topic: 'mine', vi: 'v', en: 'e', note: '', updatedAt: deps.clock().toISOString() };

    // When
    const [matching, mismatched] = await Promise.all([
      call({ method: 'PUT', path: '/v1/cards/mine-abc123', token, body: card }),
      call({ method: 'PUT', path: '/v1/cards/mine-other1', token, body: card }),
    ]);

    // Then
    assert.equal(matching.status, 200);
    assert.equal(mismatched.status, 400);
  });
});

describe('given a browser calling from the web version', () => {
  it('the_allowed_origin_gets_cors_headers_and_others_do_not', async () => {
    const { call } = server(world());

    const [allowed, other] = await Promise.all([
      call({ method: 'OPTIONS', path: '/v1/profile', origin: ORIGIN }),
      call({ method: 'OPTIONS', path: '/v1/profile', origin: 'https://evil.example' }),
    ]);

    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers['access-control-allow-origin'], ORIGIN);
    assert.equal(other.headers['access-control-allow-origin'], undefined);
  });

  it('answers_are_json_never_cached_and_not_sniffable', async () => {
    const { call } = server(world());

    const result = await call({ method: 'GET', path: '/v1/nothing' });

    assert.equal(result.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(result.headers['cache-control'], 'no-store');
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
  });
});

describe('the log line', () => {
  it('carries_route_status_time_and_code_but_no_body_or_token', async () => {
    // Given
    const deps = world();
    const { call, lines } = server(deps);
    const code = await invite(deps);

    // When
    await call({ method: 'POST', path: '/v1/auth/signup', body: { inviteCode: code, username: 'trung', password: PASSWORD, displayName: 'Secret Name', deviceName: 'Pixel', lang: 'vi' } });

    // Then
    const [line] = lines;
    assert.deepEqual(Object.keys(line ?? {}).toSorted(), ['method', 'ms', 'path', 'requestId', 'status']);
    const text = JSON.stringify(line);
    assert.equal(text.includes(PASSWORD), false);
    assert.equal(text.includes('Secret Name'), false);
    assert.equal(text.includes(code), false);
  });

  it('an_unexpected_error_is_logged_by_name_and_answered_as_busy', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const broken: World = { ...deps, users: { ...deps.users, get: () => Promise.reject(new RangeError('boom')) } };
    const { call, lines } = server(broken);

    // When
    const result = await call({ method: 'GET', path: '/v1/profile', token });

    // Then
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { error: 'busy' });
    assert.equal(lines[0]?.error, 'RangeError');
  });
});
