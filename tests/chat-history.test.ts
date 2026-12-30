import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_CHAT_BYTES } from '../src/chat-file.ts';
import { chatRequestBody } from '../src/chat-request.ts';
import {
  chatFollowups,
  chatSources,
  projectImagePath,
  deleteThread,
  HISTORY_LIMIT,
  HISTORY_TTL_MS,
  LEGACY_STORE,
  readThreads,
  STORE,
  THREAD_LIMIT,
  updateThreads,
  writeThreads,
  type ChatThread,
  type ChatTurn,
} from '../src/chat-history.ts';

const now = 1_000_000_000;
const thread = (
  id: string,
  updatedAt = now,
  saved = false,
  turns: ChatTurn[] = [{ role: 'user', content: 'Hello' }],
): ChatThread => ({ id, title: id, updatedAt, saved, turns });

test('chat requests trim history before serializing the retained turns once', (t) => {
  const turns = Array.from({ length: 13 }, (_, i): ChatTurn =>
    i % 2
      ? { role: 'assistant', content: 'ř'.repeat(6000) }
      : { role: 'user', content: '🙂'.repeat(1000) },
  );
  const expected = JSON.stringify({ lang: 'cs', messages: turns.slice(-7) });
  const stringify = t.mock.method(JSON, 'stringify');
  assert.equal(chatRequestBody('cs', turns), expected);
  assert.equal(stringify.mock.callCount(), 1);
});

test('chat requests keep an exact UTF-8 fit and drop the oldest turn one byte over', () => {
  const latest: ChatTurn = { role: 'user', content: 'Příliš 🐎' };
  const oldest: ChatTurn = { role: 'user', content: '', images: [''] };
  const turns = [oldest, latest];
  const overhead = Buffer.byteLength(JSON.stringify({ lang: 'cs', messages: turns }));
  // Synthetic three-byte characters exercise the worst case for the UTF-8 bound.
  const size = MAX_CHAT_BYTES - overhead;
  oldest.images = ['界'.repeat(Math.floor(size / 3)) + 'x'.repeat(size % 3)];
  assert.equal(Buffer.byteLength(chatRequestBody('cs', turns)), MAX_CHAT_BYTES);
  oldest.images[0] += 'x';
  assert.equal(chatRequestBody('cs', turns), JSON.stringify({ lang: 'cs', messages: [latest] }));
});

test('stored history strips attachment payloads and credentials but retains markers and followups', () => {
  const followups = ['What projects?', 'What technologies?', 'What experience?'];
  const value = thread('image-chat', now, false, [
    { role: 'user', content: '', images: ['private-image'] },
    { role: 'assistant', content: 'A visual observation.', followups },
    {
      role: 'user',
      content: '',
      files: [{ filename: 'private-name.txt', file_data: 'private-file' }],
    },
  ]);
  const raw = writeThreads([value], value.id, false, now);
  assert(!raw.includes('private-image'));
  assert(!raw.includes('private-file'));
  assert(!raw.includes('private-name'));
  assert.deepEqual(readThreads(raw, null, now).threads[0]?.turns, [
    { role: 'user', content: '', sources: [], imageExpired: true },
    { role: 'assistant', content: 'A visual observation.', sources: [], followups },
    { role: 'user', content: '', sources: [], imageExpired: true },
  ]);
  const corrupt = JSON.stringify({
    version: 3,
    activeId: 'injected',
    token: 'private-token',
    threads: [
      {
        ...thread('injected'),
        token: 'private-token',
        turns: [
          {
            role: 'user',
            content: 'A project?',
            images: ['private-image'],
            token: 'private-token',
          },
        ],
      },
    ],
  });
  const recovered = readThreads(corrupt, null, now);
  const rewritten = writeThreads(recovered.threads, recovered.activeId, false, now);
  assert(!rewritten.includes('private-token'));
  assert(!rewritten.includes('private-image'));
  assert.deepEqual(chatFollowups(['Same', 'Same', 'Other']), []);
  assert.deepEqual(chatFollowups(['Same', ' same ']), []);
  assert.deepEqual(chatFollowups(['First', 'Second', 'Third', 'Fourth']), []);
  assert.deepEqual(chatFollowups(['First', 'Second', 'x'.repeat(161)]), []);
});

test('history retains zero to three followups without reviving older suggestions', () => {
  for (const count of [0, 1, 2, 3]) {
    const followups = ['First?', 'Second?', 'Third?'].slice(0, count);
    const turns: ChatTurn[] = [
      { role: 'user', content: 'A project?' },
      { role: 'assistant', content: 'Answer.', followups },
      { role: 'user', content: 'Thank you.' },
      { role: 'assistant', content: 'You are welcome.', followups: [] },
    ];
    const raw = writeThreads([thread('questions', now, true, turns)], 'questions', true, now);
    const restored = readThreads(null, raw, now).threads[0]!.turns;
    assert.deepEqual(chatFollowups(restored[1]?.followups), followups);
    assert.deepEqual(chatFollowups(restored.at(-1)?.followups), []);
  }
});

test('version 2 history migrates without losing text, image markers or an existing save choice', () => {
  const turns = [
    { role: 'user', content: 'A project?', imageExpired: true },
    { role: 'assistant', content: 'The documented answer.' },
  ];
  const raw = JSON.stringify({ version: 2, updatedAt: now, turns });
  const migrated = readThreads(raw, raw, now);
  assert.equal(migrated.activeId, 'legacy');
  assert.equal(migrated.threads.length, 1);
  assert.equal(migrated.threads[0]?.saved, true);
  assert.equal(migrated.threads[0]?.title, 'A project?');
  assert.equal(migrated.threads[0]?.updatedAt, now);
  assert.deepEqual(migrated.threads[0]?.turns, [
    { ...turns[0], sources: [] },
    { ...turns[1], sources: [] },
  ]);
  assert.equal(readThreads(raw, null, now).threads[0]?.saved, false);
  const unsaved = writeThreads([{ ...migrated.threads[0]!, saved: false }], 'legacy', false, now);
  const saved = writeThreads(migrated.threads, 'legacy', true, now);
  assert.equal(readThreads(unsaved, saved, now).threads[0]?.saved, false);
  assert.deepEqual(readThreads(raw, null, now + HISTORY_TTL_MS).threads, []);
  assert.deepEqual(readThreads(raw, null, now - 1).threads, []);
});

test('merging prefers newer data and preserves the tab save choice on equal timestamps', () => {
  const session = writeThreads([thread('same'), thread('tab')], 'tab', false, now);
  const local = JSON.stringify({
    version: 3,
    activeId: 'same',
    threads: [thread('same', now, true), thread('saved', now, true), thread('not-saved')],
  });
  const merged = readThreads(session, local, now);
  assert.equal(merged.activeId, 'tab');
  assert.equal(merged.threads.find((item) => item.id === 'same')?.saved, false);
  assert(!merged.threads.some((item) => item.id === 'not-saved'));
  const savedRaw = writeThreads(merged.threads, merged.activeId, true, now + 100);
  const saved = readThreads(null, savedRaw, now + 100);
  assert.deepEqual(
    saved.threads.map((item) => item.id),
    ['saved'],
  );
  assert.equal(saved.threads[0]?.updatedAt, now);
  assert.equal(JSON.parse(savedRaw).activeId, null);
  const newer = writeThreads([thread('same', now + 1, true)], 'same', true, now + 1);
  assert.equal(
    readThreads(session, newer, now + 1).threads.find((item) => item.id === 'same')?.updatedAt,
    now + 1,
  );
});

test('a saved chat recovers the missing prefix of an old size-trimmed tab copy', () => {
  const turns: ChatTurn[] = [
    { role: 'user', content: 'First question' },
    { role: 'assistant', content: 'First answer' },
    { role: 'user', content: 'Next question' },
  ];
  const saved = thread('shared', now, true, turns);
  const local = writeThreads([saved], saved.id, true, now);
  const tab = writeThreads([{ ...saved, turns: turns.slice(1) }], saved.id, false, now);
  const restored = readThreads(tab, local, now);
  const active = restored.threads[0]!;
  const unsaved = updateThreads(restored.threads, active, local, 'unsave', now);
  const session = writeThreads(unsaved.threads, active.id, false, now);
  const reloaded = readThreads(session, unsaved.local, now).threads[0]!;
  assert.equal(reloaded.saved, false);
  assert.deepEqual(
    reloaded.turns.map((turn) => turn.content),
    turns.map((turn) => turn.content),
  );
  const draft = thread('shared', now, false, turns.slice(1));
  const tabOnly = writeThreads([draft], draft.id, false, now);
  assert.equal(readThreads(tabOnly, local, now).threads[0]?.turns.length, 2);
});

test('a deleted saved chat remains readable in a stale tab without being saved again', () => {
  const stale = writeThreads([thread('deleted', now, true)], 'deleted', false, now);
  const empty = writeThreads([], null, true, now);
  const restored = readThreads(stale, empty, now);
  assert.equal(restored.activeId, 'deleted');
  assert.equal(restored.threads[0]?.saved, false);
  assert.equal(restored.threads[0]?.turns[0]?.content, 'Hello');
  assert.deepEqual(
    readThreads(null, writeThreads(restored.threads, 'deleted', true, now), now).threads,
    [],
  );
  // A missing or unreadable persistent envelope does not establish a deletion.
  for (const unavailable of [null, '{'])
    assert.equal(readThreads(stale, unavailable, now).threads[0]?.saved, true);
});

function historyStorage(raw: string) {
  const data = new Map([[STORE, raw]]);
  return {
    blocked: false,
    capacity: Infinity,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (this.blocked) throw new DOMException('Storage blocked', 'SecurityError');
      if (value.length > this.capacity)
        throw new DOMException('Storage full', 'QuotaExceededError');
      data.set(key, value);
    },
    removeItem(key: string) {
      if (this.blocked) throw new DOMException('Storage blocked', 'SecurityError');
      data.delete(key);
    },
  };
}

test('a blocked deletion remains visible on reload and retry removes only the requested chat', () => {
  const target = thread('target', now, true);
  const other = thread('other', now, true);
  const draft = thread('draft');
  const tab = writeThreads([target, other, draft], target.id, false, now);
  const device = writeThreads([target, other], other.id, true, now);
  for (const blocked of ['tab', 'device']) {
    const sessionStorage = historyStorage(tab);
    const localStorage = historyStorage(device);
    const browser = { sessionStorage, localStorage };
    const reload = () =>
      readThreads(sessionStorage.getItem(STORE), localStorage.getItem(STORE), now);
    const storage = blocked === 'tab' ? sessionStorage : localStorage;
    storage.blocked = true;
    assert.equal(deleteThread(target, browser, now), blocked);
    assert.equal(localStorage.getItem(STORE), device);
    assert.equal(reload().threads.find((entry) => entry.id === target.id)?.saved, true);
    storage.blocked = false;
    assert.equal(deleteThread(target, browser, now), null);
    assert.deepEqual(
      reload().threads.map(({ id, saved }) => [id, saved]),
      [
        [other.id, true],
        [draft.id, false],
      ],
    );
    assert.equal(deleteThread(draft, browser, now), null);
    assert.deepEqual(
      reload().threads.map((entry) => entry.id),
      [other.id],
    );
  }
});

test('deletion retries a full tab without discarding either 24-turn conversation', () => {
  const turns = (id: string) =>
    Array.from({ length: HISTORY_LIMIT }, (_, index): ChatTurn => ({
      role: index % 2 ? 'assistant' : 'user',
      content: `${id} ${index}`,
    }));
  const target = thread('target', now, true);
  const saved = thread('saved', now, true, turns('saved'));
  const draft = thread('draft', now, false, turns('draft'));
  const sessionStorage = historyStorage(writeThreads([target, saved, draft], draft.id, false, now));
  const localStorage = historyStorage(writeThreads([target, saved], target.id, true, now));
  sessionStorage.capacity = writeThreads([draft], draft.id, false, now).length;
  assert.equal(deleteThread(target, { sessionStorage, localStorage }, now), null);
  assert.equal(sessionStorage.getItem(STORE), writeThreads([draft], draft.id, false, now));
  assert.equal(localStorage.getItem(STORE), writeThreads([saved], null, true, now));
});

test('a concurrent save during tab cleanup survives deletion without Web Locks', () => {
  const target = thread('target', now, true);
  const draft = thread('draft');
  const other = thread('other', now, true);
  const sessionStorage = historyStorage(writeThreads([target, draft], draft.id, false, now));
  const localStorage = historyStorage(writeThreads([target], target.id, true, now));
  const setItem = sessionStorage.setItem.bind(sessionStorage);
  sessionStorage.setItem = (key, value) => {
    setItem(key, value);
    localStorage.setItem(STORE, writeThreads([target, other], other.id, true, now));
  };
  assert.equal(deleteThread(target, { sessionStorage, localStorage }, now), null);
  assert.equal(localStorage.getItem(STORE), writeThreads([other], other.id, true, now));
});

test('a blocked last-chat deletion cannot expose a legacy chat or remove the device copy', () => {
  const target = thread('target', now, true);
  const raw = writeThreads([target], target.id, true, now);
  const browser = { sessionStorage: historyStorage(raw), localStorage: historyStorage(raw) };
  const legacy = JSON.stringify({ version: 2, updatedAt: now, turns: target.turns });
  browser.sessionStorage.setItem(LEGACY_STORE, legacy);
  browser.sessionStorage.blocked = true;
  assert.equal(deleteThread(target, browser, now), 'tab');
  assert.equal(browser.localStorage.getItem(STORE), raw);
  browser.sessionStorage.blocked = false;
  assert.equal(deleteThread(target, browser, now), null);
  assert.equal(browser.sessionStorage.getItem(STORE), null);
  assert.equal(browser.sessionStorage.getItem(LEGACY_STORE), null);
  assert.equal(browser.localStorage.getItem(STORE), writeThreads([], null, true, now));
});

test('a live tab cannot restore a deleted chat by opening history, sending or finishing a reply', () => {
  const active = thread('deleted', now, true);
  const local = writeThreads([thread('keep', now, true)], 'keep', true, now);
  for (const role of ['user', 'assistant'] as const) {
    const turns = [...active.turns, { role, content: 'New message' }];
    const update = updateThreads([active], active, local, { turns }, now + 1);
    assert.equal(update.local, null);
    assert.equal(update.active.saved, false);
    assert.deepEqual(update.active.turns, turns);
    assert.deepEqual(
      update.threads.map((item) => item.id),
      ['deleted', 'keep'],
    );
    const saved = updateThreads(update.threads, update.active, local, 'save', now + 2);
    assert.deepEqual(
      readThreads(null, saved.local, now + 2).threads.map((item) => item.id),
      ['deleted', 'keep'],
    );
    assert.equal(saved.active.updatedAt, now + 1);
  }
  const refresh = updateThreads([active], active, local, 'refresh', now);
  assert.equal(refresh.local, null);
  assert.equal(refresh.active.saved, false);
  for (const unavailable of [null, '{']) {
    const pending = updateThreads([active], active, unavailable, 'refresh', now);
    assert.equal(pending.active.saved, true);
    assert.equal(pending.local, null);
  }
});

test('a failed device change preserves the save choice and keeps new turns across switches', () => {
  const saved = thread('original', now, true);
  const local = writeThreads([saved], saved.id, true, now);
  const draft = thread('draft');
  for (const active of [saved, draft]) {
    const change = active.saved ? 'unsave' : 'save';
    const attempt = updateThreads([active], active, null, change, now);
    assert.equal(attempt.failed, true);
    assert.equal(attempt.active.saved, active.saved);
    assert.equal(attempt.local, null);
  }

  const turns: ChatTurn[] = [...saved.turns, { role: 'assistant', content: 'Latest reply' }];
  const edit = updateThreads([saved, draft], saved, null, { turns }, now + 1);
  assert.equal(edit.failed, true);
  assert.equal(edit.active.saved, false);
  assert.equal(edit.local, null);
  const switched = updateThreads(edit.threads, draft, local, 'refresh', now + 2);
  const session = writeThreads(switched.threads, draft.id, false, now + 2);
  const restored = readThreads(session, local, now + 2);
  assert.equal(restored.threads.find((item) => item.id === saved.id)?.turns.length, 1);
  const copy = restored.threads.find((item) => item.turns.length === 2)!;
  assert.equal(copy.saved, false);
  assert.equal(copy.turns[1]?.content, 'Latest reply');
  const retry = updateThreads(restored.threads, copy, local, 'save', now + 3);
  assert.equal(retry.failed, false);
  assert.deepEqual(
    readThreads(null, retry.local, now + 3).threads.map((item) => item.turns.length),
    [2, 1],
  );
});

test('a later save in another tab cannot replace a reply completed after unsaving', () => {
  const active = thread('shared', now, true);
  const original = writeThreads([active], active.id, true, now);
  const unsaved = updateThreads([active], active, original, 'unsave', now);
  const reply = updateThreads(
    [active],
    active,
    unsaved.local,
    { turns: [...active.turns, { role: 'assistant', content: 'Tab-only reply' }] },
    now + 1,
  );
  const saved = updateThreads(unsaved.threads, unsaved.active, unsaved.local, 'save', now + 2);
  const other = updateThreads(
    saved.threads,
    saved.active,
    saved.local,
    { turns: [...active.turns, { role: 'assistant', content: 'Device reply' }] },
    now + 3,
  );
  const unchanged = readThreads(unsaved.session(), other.local, now + 4);
  assert.equal(unchanged.threads[0]?.turns.at(-1)?.content, 'Device reply');
  const restored = readThreads(reply.session(), other.local, now + 4);
  const draft = restored.threads.find((entry) => entry.id === restored.activeId)!;
  assert.equal(draft.turns.at(-1)?.content, 'Tab-only reply');
  assert.equal(draft.saved, false);
  const retry = updateThreads(restored.threads, draft, other.local, 'save', now + 5);
  assert.deepEqual(
    readThreads(null, retry.local, now + 5).threads.map((entry) => entry.turns.at(-1)?.content),
    ['Tab-only reply', 'Device reply'],
  );
});

test('a full device history cannot evict other tab-only chats during save or reload', () => {
  const active = thread('active');
  const older = thread('only-in-this-tab', now - 1);
  const saved = Array.from({ length: THREAD_LIMIT }, (_, i) => thread(`saved-${i}`, now, true));
  const local = writeThreads(saved, null, true, now);
  const update = updateThreads([active, older], active, local, 'save', now);
  assert.equal(update.full, true);
  assert.equal(update.local, null);
  assert.equal(update.active.saved, false);
  const session = writeThreads(update.threads, active.id, false, now);
  const restored = readThreads(session, local, now);
  assert.equal(restored.threads.length, THREAD_LIMIT);
  assert.equal(restored.threads.find((item) => item.id === older.id)?.saved, false);
});

test('a stale edit keeps both versions, even for messages written in the same millisecond', () => {
  const active = thread('shared', now, true);
  const turns: ChatTurn[] = [...active.turns, { role: 'assistant', content: 'Delayed answer' }];
  for (const time of [now, now + 1]) {
    const other = thread('shared', time, true, [{ role: 'user', content: 'Other tab' }]);
    const local = writeThreads([other], other.id, true, time);
    const refresh = updateThreads([active], active, local, 'refresh', time);
    assert.equal(refresh.local, null);
    const browser = {
      sessionStorage: historyStorage(refresh.session()),
      localStorage: historyStorage(local),
    };
    assert.equal(deleteThread(active, browser, time), 'changed');
    assert.equal(browser.localStorage.getItem(STORE), local);
    assert.equal(browser.sessionStorage.getItem(STORE), refresh.session());
    const unsave = updateThreads(refresh.threads, refresh.active, local, 'unsave', time);
    assert.equal(unsave.local, null);
    assert.equal(unsave.failed, true);
    assert.equal(unsave.active.saved, true);
    assert.equal(
      readThreads(refresh.session(true), null, time).threads[0]?.turns[0]?.content,
      'Hello',
    );
    const edit = updateThreads(refresh.threads, refresh.active, local, { turns }, time + 1);
    assert.equal(edit.local, null);
    assert.notEqual(edit.active.id, other.id);
    assert.equal(edit.active.saved, false);
    const session = writeThreads(edit.threads, edit.active.id, false, time + 1);
    const restored = readThreads(session, local, time + 1);
    assert.equal(restored.threads[0]?.turns.at(-1)?.content, 'Delayed answer');
    assert.equal(restored.threads[1]?.turns[0]?.content, 'Other tab');
  }
});

test('a smaller tab snapshot omits only confirmed device copies and restores the selection', () => {
  const link = 'https://github.com/Majkey25/ScanIt';
  const draft = thread('draft', now, false, [
    { role: 'user', content: '', images: ['private-image'] },
    {
      role: 'assistant',
      content: 'Answer [S1]',
      sources: [{ id: 'S1', url: null, title: 'Document', excerpt: 'Page one' }],
      followups: ['Which page?'],
    },
    { role: 'user', content: 'Where is the code?' },
    {
      role: 'assistant',
      content: `[Repository](${link})`,
      sources: [{ id: 'S2', url: null, title: 'Projects', links: [link] }],
    },
  ]);
  const saved = thread('selected', now, true);
  const local = writeThreads([saved], null, true, now);
  const refresh = updateThreads([draft, saved], saved, local, 'refresh', now);
  const compact = refresh.session(true);
  assert(!compact.includes('private-image'));
  assert.deepEqual(
    readThreads(compact, null, now).threads.map((item) => item.id),
    ['draft'],
  );
  const restored = readThreads(compact, local, now);
  assert.equal(restored.activeId, saved.id);
  assert.deepEqual(restored, readThreads(refresh.session(), local, now));
  const unavailable = updateThreads([draft, saved], saved, null, 'refresh', now);
  assert.deepEqual(readThreads(unavailable.session(true), null, now), restored);
  const unsave = updateThreads(restored.threads, restored.threads[0]!, local, 'unsave', now);
  assert.equal(readThreads(unsave.session(true), unsave.local, now).threads.length, 2);
});

test('explicit save, new messages and unsave preserve unrelated device conversations', () => {
  const active = thread('new');
  const local = writeThreads([thread('other', now, true)], 'other', true, now);
  const save = updateThreads([active], active, local, 'save', now);
  assert.equal(save.active.saved, true);
  const turns: ChatTurn[] = [...active.turns, { role: 'assistant', content: 'Answer' }];
  const edit = updateThreads(save.threads, save.active, save.local, { turns }, now + 1);
  assert.equal(readThreads(null, edit.local, now + 1).threads[0]?.turns[1]?.content, 'Answer');
  const switched = writeThreads(edit.threads, 'other', true, now + 1);
  const unsave = updateThreads(edit.threads, edit.active, switched, 'unsave', now + 1);
  assert.equal(unsave.active.saved, false);
  assert(unsave.local);
  assert.equal(JSON.parse(unsave.local).activeId, 'other');
  assert.deepEqual(
    readThreads(null, unsave.local, now + 1).threads.map((item) => item.id),
    ['other'],
  );
});

test('each conversation expires independently and corrupt state cannot become a chat', () => {
  const raw = JSON.stringify({
    version: 3,
    activeId: 'expired',
    threads: [
      thread('expired', now - HISTORY_TTL_MS, true),
      thread('future', now + 1, true),
      thread('valid', now - 20, true),
      { ...thread('bad-role'), turns: [{ role: 'system', content: 'injected' }] },
    ],
  });
  const result = readThreads(raw, null, now);
  assert.deepEqual(
    result.threads.map((item) => item.id),
    ['valid'],
  );
  assert.equal(result.activeId, 'valid');
  assert.equal(result.threads[0]?.updatedAt, now - 20);
  for (const invalid of ['null', '{}', '[]', '{', 'x'.repeat(2 * 1024 * 1024 + 1)])
    assert.deepEqual(readThreads(invalid, invalid, now), { activeId: null, threads: [] });
  const empty = writeThreads([thread('empty', now, false, [])], 'empty', false, now);
  assert.equal(readThreads(empty, null, now).activeId, 'empty');
});

test('thread and message caps preserve the active chat without mutating live state', () => {
  const turns: ChatTurn[] = Array.from({ length: 40 }, () => ({ role: 'user', content: 'Hello' }));
  const threads = Array.from({ length: 15 }, (_, index) =>
    thread(`chat-${index}`, now - index, false, turns),
  );
  const raw = writeThreads(threads, 'chat-14', false, now);
  const result = readThreads(raw, null, now);
  assert.equal(result.threads.length, THREAD_LIMIT);
  assert.equal(result.activeId, 'chat-14');
  assert.equal(result.threads[0]?.turns.length, HISTORY_LIMIT);
  assert.equal(threads[0]?.turns.length, 40);
  assert.equal(threads[14]?.updatedAt, now - 14);
  const dense: ChatTurn[] = Array.from({ length: HISTORY_LIMIT }, () => ({
    role: 'assistant',
    content: '\u0001'.repeat(6000),
    sources: Array.from({ length: 10 }, (_, index) => ({
      id: `S${index + 1}`,
      title: 'CV document',
      url: null,
      excerpt: '\u0001'.repeat(1200),
      links: Array.from(
        { length: 10 },
        (_, link) => `https://github.com/Majkey25/${link}${'x'.repeat(1950)}`,
      ),
    })),
  }));
  const bounded = writeThreads(
    [thread('active', now, false, dense), thread('old', now - 1, false, dense)],
    'active',
    false,
    now,
  );
  assert(bounded.length <= 2 * 1024 * 1024);
  const restored = readThreads(bounded, null, now);
  assert.equal(restored.activeId, 'active');
  assert.deepEqual(
    restored.threads.map(({ id, turns }) => [id, turns.length]),
    [
      ['active', HISTORY_LIMIT],
      ['old', HISTORY_LIMIT],
    ],
  );
  assert.equal(restored.threads[1]?.turns[0]?.content, dense[0]?.content);
  assert.equal(dense.length, HISTORY_LIMIT);
  assert.equal(dense[0]?.sources?.[0]?.links?.length, 10);
  // A device write must fail before silently dropping an older saved chat or part of this one.
  const active = thread('active', now, false, dense);
  const old = thread('old', now - 1, true);
  const local = writeThreads([old], old.id, true, now);
  assert.throws(() => updateThreads([active, old], active, local, 'save', now), RangeError);
});

test('an oversized tab snapshot cannot silently replace the last complete history', () => {
  const turns: ChatTurn[] = Array.from({ length: HISTORY_LIMIT }, () => ({
    role: 'assistant',
    content: '\u0001'.repeat(6000),
  }));
  const threads = ['one', 'two', 'three'].map((id) => thread(id, now, false, turns));
  assert.throws(() => writeThreads(threads, 'one', false, now), RangeError);
});

test('stored citations cannot activate unsafe URLs and private-file excerpts remain available', () => {
  assert.equal(
    chatSources([{ id: 'S1', title: 'CV', url: null, excerpt: 'x'.repeat(6000) }])[0]?.excerpt
      ?.length,
    1200,
  );
  const sources = [
    { id: 'S1', title: 'Safe', url: 'https://github.com/Majkey25' },
    { id: 'S2', title: 'Script', url: 'javascript:alert(1)' },
    { id: 'S3', title: 'Credentials', url: 'https://user:password@example.com/' },
    { id: 'S4', title: 'Data', url: 'data:text/html,test' },
  ];
  assert.deepEqual(chatSources(sources), [sources[0]]);
  assert.deepEqual(
    chatSources([
      { id: 'S10', title: 'CV document', url: null, excerpt: 'Page 1: professional experience' },
    ]),
    [{ id: 'S10', title: 'CV document', url: null, excerpt: 'Page 1: professional experience' }],
  );
});

test('history parses repeated canonical URLs once per operation', (t) => {
  const url = 'https://example.org/project/';
  const link = 'https://example.org/code';
  const sources = [{ id: 'S1', title: 'Project', url, links: [link, url, link] }];
  const answer: ChatTurn = { role: 'assistant', content: 'Answer [S1]', sources };
  const active = thread('a', now, true, [answer, answer]);
  const threads = [active, thread('b', now, true, [answer])];
  const raw = JSON.stringify({ version: 3, activeId: 'a', threads });
  const urls = t.mock.method(globalThis, 'URL');
  assert.equal(writeThreads(threads, 'a', true, now), raw);
  assert.equal(urls.mock.callCount(), 2);
  const update = updateThreads(threads, active, raw, 'save', now);
  assert.equal(update.local, raw);
  assert.equal(urls.mock.callCount(), 4);
  assert.equal(update.session(), raw);
  assert.equal(urls.mock.callCount(), 6);
});

test('normalizing a source URL never makes its original spelling a valid link', () => {
  const url = 'https://EXAMPLE.org:443';
  const canonical = 'https://example.org/';
  const source = { id: 'S1', title: 'Project', url };
  const sources = [source, { ...source, links: [url] }, { ...source, links: [canonical] }];
  assert.deepEqual(chatSources(sources), [
    { ...source, url: canonical },
    { ...source, url: canonical, links: [canonical] },
  ]);
});

test('saved citations still match project images after a rename', () => {
  for (const [former, current] of [
    ['seliascan', 'scanglint'],
    ['selia-weather', 'rainreel'],
    ['paste-to-copy', 'paste-to-download'],
  ]) {
    for (const locale of ['', '/cs']) {
      const url = 'https://init-chat.majkeylab.workers.dev' + locale + '/work/' + former + '/';
      const sources = [{ id: 'S1', title: former, url }];
      const turn = thread('legacy', now, true, [{ role: 'assistant', content: '[S1]', sources }]);
      const raw = writeThreads([turn], turn.id, true, now);
      const source = readThreads(null, raw, now).threads[0]!.turns[0]!.sources![0]!;
      assert.equal(source.url, url);
      assert.equal(projectImagePath(new URL(source.url!).pathname), '/work/' + current + '/');
      assert.equal(projectImagePath(locale + '/work/' + current), '/work/' + current + '/');
    }
  }
  assert.equal(projectImagePath('/work/seliascan/other/'), '/work/seliascan/other/');
});

test('source links survive history while URL excerpts stay transient', () => {
  const links = ['https://github.com/Majkey25/ScanIt'];
  const sources = [
    {
      id: 'S1',
      title: 'Scanner',
      url: 'https://init-chat.majkeylab.workers.dev/work/scanglint/',
      links,
      excerpt: 'Transient web evidence',
    },
    { id: 'S2', title: 'Approved file', url: null, links, excerpt: 'Approved file evidence' },
  ];
  const value = thread('links', now, true, [
    { role: 'assistant', content: '[Repository](https://github.com/Majkey25/ScanIt)', sources },
  ]);
  const raw = writeThreads([value], value.id, true, now);
  assert(!raw.includes('Transient web evidence'));
  assert.deepEqual(readThreads(null, raw, now).threads[0]?.turns[0]?.sources, [
    { id: 'S1', title: sources[0]!.title, url: sources[0]!.url, links },
    sources[1],
  ]);
  for (const invalid of [
    'not an array',
    [null],
    ['javascript:alert(1)'],
    ['https://user:password@example.org/'],
    ['https://GITHUB.com/Majkey25'],
    ['https://example.org/' + 'x'.repeat(2048)],
    Array.from({ length: 11 }, () => links[0]),
  ])
    for (const source of sources)
      assert.deepEqual(chatSources([{ ...source, links: invalid }]), []);
});
