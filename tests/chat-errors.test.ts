import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetryChatError, chatErrorCode, chatErrors, chatHttpError } from '../src/chat-errors.ts';
import { createMarkdownStream, readChatStream } from '../src/chat-stream.ts';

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

function streamBody() {
  const children: Node[] = [];
  const interaction = { focus: false, pressed: false, caret: false, crossing: false };
  const body = {
    ownerDocument: {
      get activeElement() {
        return interaction.focus ? children[0] : null;
      },
      getSelection: () => ({
        isCollapsed: !interaction.crossing,
        anchorNode: interaction.caret ? children[0] : null,
        rangeCount: interaction.caret || interaction.crossing ? 1 : 0,
        getRangeAt: () => ({
          intersectsNode: (node: Node) => node === body && interaction.crossing,
        }),
      }),
    },
    contains: (node: Node) => children.includes(node),
    matches: (selector: string) => selector === ':active' && interaction.pressed,
    childNodes: children,
    lastChild: { remove: () => children.pop() },
    append: (...nodes: Node[]) => children.push(...nodes),
    replaceChildren: (...nodes: Node[]) => children.splice(0, children.length, ...nodes),
  } as unknown as HTMLElement;
  return { body, children, interaction };
}

test('streaming replaces the whole reply during focus, presses and text selection', () => {
  for (const kind of ['focus', 'pressed', 'caret', 'crossing'] as const) {
    const { body, children, interaction } = streamBody();
    const paint = createMarkdownStream((text) => [{ textContent: text } as Node]);
    const sources = [{ id: 'S1', title: 'Docs', url: null }];
    paint(body, 'First [S1]\n\nNext', sources);
    const first = children[0];
    interaction[kind] = true;
    const reply = 'First [S1]\n\nNext word';
    paint(body, reply, sources);
    assert.notEqual(children[0], first, kind);
    assert.equal(children[0]?.textContent, reply, kind);
  }
});

test('streaming recreates Markdown links on each paint to reset their hover transition', () => {
  const { body, children } = streamBody();
  const paint = createMarkdownStream((text) => [{ textContent: text } as Node]);
  const sources = [{ id: 'S1', title: 'Docs', url: 'https://example.com/' }];
  const reply = '[Docs](https://example.com/)\n\nNext';
  paint(body, reply, sources);
  const first = children[0];
  paint(body, reply + ' word', sources);
  assert.notEqual(children[0], first);
  assert.equal(children[0]?.textContent, reply + ' word');
});

test('streaming reuses completed blocks but always repaints the block with the caret', () => {
  const { body, children } = streamBody();
  const parsed: string[] = [];
  const paint = createMarkdownStream((text) => {
    parsed.push(text);
    return text
      .trim()
      .split('\n\n')
      .map((textContent) => ({ textContent }) as Node);
  });
  const sources = [{ id: 'S1', title: 'Docs', url: null }];
  const answer = '[S1]\n\n- one\n- two\n\n';
  paint(body, answer, sources);
  const [first, list] = children;
  parsed.length = 0;
  paint(body, answer + '  ', sources);
  assert.deepEqual(parsed, ['- one\n- two\n\n  ']);
  assert.equal(children[0], first);
  assert.notEqual(children[1], list);

  paint(body, answer + 'more', sources);
  paint(body, answer + 'more text', sources);
  assert.deepEqual(
    children.map((node) => node.textContent),
    ['[S1]', '- one\n- two', 'more text'],
  );
  assert.equal(children[0], first);
  const updated = [{ id: 'S1', title: 'New docs', url: null }];
  paint(body, answer + 'more text', updated);
  assert.notEqual(children[0], first);
  paint(body, 'Edited\n\nmore', updated);
  assert.equal(children[0]?.textContent, 'Edited');
  const fenced = 'Edited\n\n  ```\n\nmore';
  paint(body, fenced, updated);
  assert.equal(parsed.at(-1), fenced);
});
