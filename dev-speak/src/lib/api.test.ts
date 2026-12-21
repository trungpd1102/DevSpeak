import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getProfile, login, makeApi, postEvents, type FetchLike } from './api.ts';

type Sent = { url: string; method: string; headers: Record<string, string>; body?: string };

/** A server that answers every call the same way and remembers what it was sent. */
function server(status: number, body: string) {
  const sent: Sent[] = [];
  const fetchLike: FetchLike = async (url, init) => {
    sent.push({ url, ...init });
    return { status, text: async () => body };
  };
  return { sent, api: makeApi('https://api.test', fetchLike) };
}

const PROFILE = { displayName: 'Trung', goal: 'interview', lang: 'vi', newPerDay: 8, roundSize: 20, updatedAt: '2026-12-18T12:00:00.000Z' };

describe('given a server that answers a login', () => {
  it('the_token_and_profile_come_back_and_the_body_was_sent_as_json', async () => {
    // Given
    const { api, sent } = server(200, JSON.stringify({ token: 'trung.secret', profile: PROFILE }));

    // When
    const result = await login(api, { username: 'trung', password: 'Correct-Horse-Battery-9', deviceName: 'Web browser' });

    // Then
    assert.deepEqual(result, { ok: true, value: { token: 'trung.secret', profile: PROFILE } });
    assert.equal(sent[0]?.url, 'https://api.test/v1/auth/login');
    assert.equal(sent[0]?.headers['content-type'], 'application/json');
    assert.equal(JSON.parse(sent[0]?.body ?? '{}').username, 'trung');
  });
});

describe('given a session token', () => {
  it('it_is_sent_as_a_bearer_header', async () => {
    const { api, sent } = server(200, JSON.stringify(PROFILE));

    await getProfile(api, 'trung.secret');

    assert.equal(sent[0]?.headers.authorization, 'Bearer trung.secret');
    assert.equal(sent[0]?.body, undefined);
  });
});

describe('given the server refuses with a known code', () => {
  it('the_code_is_the_error', async () => {
    const { api } = server(401, JSON.stringify({ error: 'badLogin' }));

    const result = await login(api, { username: 'trung', password: 'wrong', deviceName: 'Web browser' });

    assert.deepEqual(result, { ok: false, error: 'badLogin' });
  });
});

describe('given the server answers something unreadable', () => {
  it('a_broken_error_page_counts_as_busy', async () => {
    const { api } = server(502, '<html>Bad gateway</html>');

    const result = await getProfile(api, 'trung.secret');

    assert.deepEqual(result, { ok: false, error: 'busy' });
  });

  it('a_success_of_the_wrong_shape_counts_as_busy', async () => {
    const { api } = server(200, JSON.stringify({ hello: 'world' }));

    const result = await getProfile(api, 'trung.secret');

    assert.deepEqual(result, { ok: false, error: 'busy' });
  });
});

describe('given no network', () => {
  it('the_error_is_offline', async () => {
    const api = makeApi('https://api.test', async () => {
      throw new TypeError('Failed to fetch');
    });

    const result = await postEvents(api, 'trung.secret', { batchId: 'b-00000001', deviceId: 'd-00000001', events: [] });

    assert.deepEqual(result, { ok: false, error: 'offline' });
  });
});
