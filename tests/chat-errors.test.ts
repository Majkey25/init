import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetryChatError, chatErrorCode, chatErrors, chatHttpError } from '../src/chat-errors.ts';
import { readChatStream } from '../src/chat-stream.ts';

test('chat errors preserve known causes and never expose unknown server messages', () => {
  assert.equal(chatHttpError(429, { error: 'credits' }), 'credits');
  assert.equal(chatHttpError(429, { error: 'quota' }), 'quota');
  assert.equal(chatHttpError(503, { error: 'configuration' }), 'configuration');
  assert.equal(chatHttpError(429, '<html>gateway failure</html>'), 'busy');
  assert.equal(chatHttpError(413, null), 'too_large');
  assert.equal(chatHttpError(401, {}), 'session');
  for (const raw of ['secret-canary', '__proto__', { message: 'secret-canary' }, null]) {
    assert.equal(chatErrorCode(raw), 'unavailable');
    assert.equal(chatHttpError(500, { error: raw }), 'unavailable');
  }
  for (const code of ['credits', 'quota', 'configuration', 'invalid', 'too_large'] as const)
    assert.equal(canRetryChatError(code), false);
  for (const code of ['timeout', 'challenge', 'network', 'incomplete'] as const)
    assert.equal(canRetryChatError(code), true);
  assert(chatErrors.cs.credits.includes('došly kredity'));
  assert(chatErrors.en.credits.includes('operator'));
});

test('done ends the answer without waiting for EOF or accepting later events', async () => {
  const delta = 'event: delta\ndata: {"text":"Čau"}\n\n';
  const bytes = new TextEncoder().encode(delta + 'event: done\ndata: {}\n\n' + delta);
  const split = bytes.indexOf(0xc4) + 1; // Inside the first UTF-8 character of the answer.
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes.slice(0, split));
      controller.enqueue(bytes.slice(split));
    },
  });
  const events: [string, unknown][] = [];
  await readChatStream(body, new AbortController().signal, (event, data) => {
    events.push([event, data]);
  });
  assert.deepEqual(events, [['delta', { text: 'Čau' }]]);
});

test('a stopped, dropped or failed stream never completes a partial answer', async () => {
  for (const reason of ['stopped', 'network', 'protocol', 'incomplete']) {
    const request = new AbortController();
    const bytes = new TextEncoder();
    let stream!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
    const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        stream = controller;
        stream.enqueue(bytes.encode('event: delta\ndata: {"text":"partial"}\n\n'));
      },
    });
    const received = Promise.withResolvers<void>();
    const answer = readChatStream(body, request.signal, () => received.resolve());
    await received.promise;
    if (reason === 'stopped') request.abort();
    if (reason === 'network') stream.error(new TypeError('connection lost'));
    if (reason === 'protocol') stream.close();
    if (reason === 'incomplete')
      stream.enqueue(bytes.encode('event: error\ndata: {"code":"incomplete"}\n\n'));
    const failure = reason === 'stopped' ? { name: 'AbortError' } : { message: reason };
    await assert.rejects(answer, failure);
  }
});
