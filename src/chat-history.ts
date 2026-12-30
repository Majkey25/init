import type { ChatFile } from './chat-file.ts';

// Stored chat text is untrusted. Attachments stay in memory, never browser storage.
export type ChatSource = {
  id: string;
  title: string;
  url: string | null;
  excerpt?: string;
  links?: string[];
};
export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatSource[];
  images?: string[];
  files?: ChatFile[];
  /** Legacy v3 marker also covers documents, so older tabs retain attachment-only turns. */
  imageExpired?: true;
  followups?: string[];
};
export type ChatThread = {
  id: string;
  title: string;
  updatedAt: number;
  saved: boolean;
  turns: ChatTurn[];
};
type History = { activeId: string | null; threads: ChatThread[] };

export const HISTORY_LIMIT = 24;
export const THREAD_LIMIT = 10;
export const HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const STORE = 'chat:v3';
export const LEGACY_STORE = 'chat:v2';
type HistoryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const MAX_HISTORY_CHARS = 2 * 1024 * 1024;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function sourceUrl(value: unknown, canonicalUrls: Set<string>): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  if (canonicalUrls.has(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    // Sources can be normalized, but links must already match their canonical spelling.
    const href = url.href;
    if (href === value) canonicalUrls.add(value);
    return href;
  } catch {
    return null;
  }
}

// Stored answers keep the original URL. Match its image before a browser follows the redirect.
const oldProjectPaths = new Map([
  ['/work/seliascan/', '/work/scanglint/'],
  ['/work/selia-weather/', '/work/rainreel/'],
  ['/work/paste-to-copy/', '/work/paste-to-download/'],
]);

export function projectImagePath(path: string): string {
  const local = path.replace(/^\/cs\//, '/').replace(/\/?$/, '/');
  return oldProjectPaths.get(local) ?? local;
}

export function chatSources(value: unknown): ChatSource[] {
  return readSources(value, new Set());
}

function readSources(value: unknown, canonicalUrls: Set<string>): ChatSource[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 10).flatMap((source: unknown): ChatSource[] => {
    if (
      !record(source) ||
      typeof source.id !== 'string' ||
      !/^S(?:[1-9]|10)$/.test(source.id) ||
      typeof source.title !== 'string'
    )
      return [];
    const url = source.url === null ? null : sourceUrl(source.url, canonicalUrls);
    if (source.url !== null && url === null) return [];
    const links: string[] = [];
    if (source.links !== undefined) {
      if (!Array.isArray(source.links) || source.links.length > 10) return [];
      for (const link of source.links as unknown[]) {
        if (typeof link !== 'string' || sourceUrl(link, canonicalUrls) !== link) return [];
        links.push(link);
      }
    }
    return [
      {
        id: source.id,
        title: source.title.slice(0, 160),
        url,
        ...(url === null && typeof source.excerpt === 'string'
          ? { excerpt: source.excerpt.slice(0, 1200) }
          : {}),
        ...(links.length ? { links } : {}),
      },
    ];
  });
}

export function chatFollowups(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 3 ||
    !value.every(
      (question) =>
        typeof question === 'string' &&
        question.trim() &&
        question.length <= 160 &&
        question.isWellFormed(),
    )
  )
    return [];
  const questions = value.map((question: string) => question.trim());
  const normalized = questions.map((q) => q.normalize('NFKC').toLowerCase().replace(/\s+/g, ' '));
  return new Set(normalized).size === questions.length ? questions : [];
}

function readTurns(value: unknown, canonicalUrls: Set<string>): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length > HISTORY_LIMIT) return null;
  const turns: ChatTurn[] = [];
  for (const turn of value as unknown[]) {
    if (
      !record(turn) ||
      (turn.role !== 'user' && turn.role !== 'assistant') ||
      typeof turn.content !== 'string' ||
      (!turn.content.trim() && !(turn.role === 'user' && turn.imageExpired === true)) ||
      turn.content.length > (turn.role === 'user' ? 2000 : 6000)
    )
      return null;
    const followups = turn.role === 'assistant' ? chatFollowups(turn.followups) : [];
    turns.push({
      role: turn.role,
      content: turn.content,
      sources: readSources(turn.sources, canonicalUrls),
      ...(turn.role === 'user' && turn.imageExpired === true ? { imageExpired: true } : {}),
      ...(followups.length ? { followups } : {}),
    });
  }
  return turns;
}

const current = (time: unknown, now: number): time is number =>
  typeof time === 'number' &&
  Number.isFinite(time) &&
  time >= 0 &&
  time <= now &&
  now - time < HISTORY_TTL_MS;

function decode(
  raw: string | null,
  savedOnly: boolean,
  now: number,
  canonicalUrls = new Set<string>(),
): History & { legacy?: true; version?: 3 } {
  const empty: History = { activeId: null, threads: [] };
  if (!raw || raw.length > MAX_HISTORY_CHARS) return empty;
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value)) return empty;
    if (value.version === 2 && current(value.updatedAt, now)) {
      const turns = readTurns(value.turns, canonicalUrls);
      if (!turns?.length) return empty;
      return {
        activeId: 'legacy',
        legacy: true,
        threads: [
          {
            id: 'legacy',
            title:
              turns
                .find((turn) => turn.role === 'user')
                ?.content.trim()
                .slice(0, 120) ?? '',
            updatedAt: value.updatedAt,
            saved: savedOnly,
            turns,
          },
        ],
      };
    }
    if (
      value.version !== 3 ||
      (value.activeId !== null && typeof value.activeId !== 'string') ||
      !Array.isArray(value.threads) ||
      value.threads.length > THREAD_LIMIT
    )
      return empty;
    const threads: ChatThread[] = [];
    for (const thread of value.threads as unknown[]) {
      if (
        !record(thread) ||
        typeof thread.id !== 'string' ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(thread.id) ||
        typeof thread.title !== 'string' ||
        thread.title.length > 120 ||
        !current(thread.updatedAt, now) ||
        typeof thread.saved !== 'boolean' ||
        (savedOnly && !thread.saved)
      )
        continue;
      const turns = readTurns(thread.turns, canonicalUrls);
      if (turns)
        threads.push({
          id: thread.id,
          title: thread.title,
          updatedAt: thread.updatedAt,
          saved: thread.saved,
          turns,
        });
    }
    return { activeId: value.activeId, threads, version: 3 };
  } catch {
    return empty;
  }
}

// Inactive device copies can be read again. Tab-only conversations cannot.
const historyPriority = (activeId: string | null) => (a: ChatThread, b: ChatThread) =>
  Number(b.id === activeId) - Number(a.id === activeId) ||
  Number(a.saved) - Number(b.saved) ||
  b.updatedAt - a.updatedAt;

export function readThreads(
  sessionRaw: string | null,
  localRaw: string | null,
  now = Date.now(),
): History {
  const session = decode(sessionRaw, false, now);
  const local = decode(localRaw, true, now);
  // Version 2 had no saved flag; matching local data records its existing save choice.
  const legacy = session.threads.find((thread) => thread.id === 'legacy');
  if (
    session.legacy &&
    legacy &&
    local.threads.some((thread) => thread.id === 'legacy' && thread.updatedAt === legacy.updatedAt)
  )
    legacy.saved = true;
  // Explicit current storage records deletions; keep stale tab text without saving it again.
  if (local.version === 3) {
    const saved = new Set(local.threads.map((thread) => thread.id));
    for (const thread of session.threads) if (!saved.has(thread.id)) thread.saved = false;
  }
  const merged = new Map<string, ChatThread>();
  // Equal timestamps prefer the tab's current save choice over stale persistent state.
  for (const thread of [...local.threads, ...session.threads]) {
    const previous = merged.get(thread.id);
    if (previous && thread.updatedAt < previous.updatedAt) {
      // Another tab can save this ID again. Keep a divergent tab-only reply
      // until an explicit save gives it a separate ID.
      if (
        thread.saved ||
        !previous.saved ||
        JSON.stringify(thread.turns) ===
          JSON.stringify(previous.turns.slice(0, thread.turns.length))
      )
        continue;
    }
    // Older tab caches could contain only the last few turns of a saved chat.
    if (
      previous?.saved &&
      thread.saved &&
      thread.updatedAt === previous.updatedAt &&
      thread.turns.length < previous.turns.length &&
      JSON.stringify(thread.turns) ===
        JSON.stringify(previous.turns.slice(previous.turns.length - thread.turns.length))
    )
      continue;
    merged.set(thread.id, thread);
  }
  const activeId = session.activeId ?? local.activeId;
  const threads = [...merged.values()].sort(historyPriority(activeId)).slice(0, THREAD_LIMIT);
  return {
    activeId: threads.some((thread) => thread.id === activeId)
      ? activeId
      : (threads[0]?.id ?? null),
    threads,
  };
}

export type ThreadChange = 'refresh' | 'save' | 'unsave' | { turns: ChatTurn[] };

function storedThread(thread: ChatThread, canonicalUrls: Set<string>) {
  return {
    id: thread.id,
    title: thread.title.slice(0, 120),
    updatedAt: thread.updatedAt,
    saved: thread.saved,
    turns: thread.turns
      .slice(-HISTORY_LIMIT)
      .map(({ role, content, sources, images, files, imageExpired, followups }) => {
        const questions = role === 'assistant' ? chatFollowups(followups) : [];
        return {
          role,
          content: content.slice(0, role === 'user' ? 2000 : 6000),
          ...(sources?.length ? { sources: readSources(sources, canonicalUrls) } : {}),
          ...(role === 'user' && (images?.length || files?.length || imageExpired)
            ? { imageExpired: true }
            : {}),
          ...(questions.length ? { followups: questions } : {}),
        };
      }),
  };
}

// Two edits can share a millisecond. Compare the stored turns without attachment data.
function matchesDevice(thread: ChatThread, copy: ChatThread, canonicalUrls: Set<string>) {
  return (
    thread === copy ||
    (thread.updatedAt === copy.updatedAt &&
      JSON.stringify(storedThread(copy, canonicalUrls)) ===
        JSON.stringify(storedThread({ ...thread, saved: true }, canonicalUrls)))
  );
}

/** A null device snapshot means the read or write failed, not that the device is empty. */
export function updateThreads(
  threads: ChatThread[],
  active: ChatThread,
  localRaw: string | null,
  change: ThreadChange,
  now = Date.now(),
) {
  const canonicalUrls = new Set<string>();
  const local = decode(localRaw, true, now, canonicalUrls);
  const saved = new Map(local.threads.map((thread) => [thread.id, thread]));
  const current = saved.get(active.id);
  const unavailable = !local.version && !local.legacy;
  const conflict =
    change !== 'refresh' && !!current && !matchesDevice(active, current, canonicalUrls);
  const next = { ...active };
  const edited = typeof change !== 'string';
  if (edited) {
    next.turns = change.turns.slice();
    next.title = next.turns.find((turn) => turn.role === 'user')?.content.slice(0, 120) ?? '';
    next.updatedAt = now;
  }

  // Only an explicit opt-in can save a chat deleted or unsaved by another tab.
  if (local.version === 3 && !current) next.saved = false;
  // Keep failed edits separate so switching chats cannot replace them with the older device copy.
  if ((unavailable && edited && active.saved) || (conflict && (edited || change === 'save'))) {
    next.id = crypto.randomUUID();
    next.saved = false;
  }

  let full = false;
  let changed = false;
  // A stale tab must not remove another tab's newer version.
  if (!unavailable && change === 'unsave' && !conflict) {
    next.saved = false;
    changed = saved.delete(active.id);
  } else if (!unavailable && (change === 'save' || (edited && next.saved && current))) {
    full = !saved.has(next.id) && saved.size >= THREAD_LIMIT;
    next.saved = !full;
    if (!full) {
      saved.set(next.id, next);
      changed = true;
    }
  }

  const merged = new Map(saved);
  for (const thread of threads)
    if (thread.id !== active.id && (!thread.saved || unavailable)) merged.set(thread.id, thread);
  merged.set(next.id, next);
  const visible = [...merged.values()].sort(historyPriority(next.id)).slice(0, THREAD_LIMIT);
  return {
    active: next,
    threads: visible,
    session(compact = false) {
      return serializeThreads(visible, next.id, false, now, new Set(), compact ? saved : undefined);
    },
    local: changed
      ? serializeThreads(
          [...saved.values()],
          next.saved ? next.id : local.activeId,
          true,
          now,
          canonicalUrls,
        )
      : null,
    full,
    failed:
      (unavailable && (active.saved || change === 'save')) || (change === 'unsave' && conflict),
  };
}

export function writeThreads(
  threads: ChatThread[],
  activeId: string | null,
  savedOnly = false,
  now = Date.now(),
): string {
  return serializeThreads(threads, activeId, savedOnly, now, new Set());
}

const EMPTY_HISTORY = writeThreads([], null, true);

export function readHistory(storage: HistoryStorage) {
  const current = storage.getItem(STORE);
  return {
    raw: current ?? storage.getItem(LEGACY_STORE) ?? EMPTY_HISTORY,
    migrate: current === null,
  };
}

export function writeHistory(storage: HistoryStorage, raw: string | null) {
  if (raw === null) {
    // Never expose a legacy chat by removing the current key first.
    storage.removeItem(LEGACY_STORE);
    storage.removeItem(STORE);
    return;
  }
  storage.setItem(STORE, raw);
  // The current key takes precedence even if the browser blocks legacy cleanup.
  try {
    storage.removeItem(LEGACY_STORE);
  } catch {}
}

export function writeTabHistory(
  storage: HistoryStorage,
  { threads, session }: Pick<ReturnType<typeof updateThreads>, 'threads' | 'session'>,
) {
  if (!threads.some((thread) => thread.turns.length || thread.saved))
    return writeHistory(storage, null);
  try {
    writeHistory(storage, session());
  } catch (error) {
    if (
      !(error instanceof RangeError) &&
      !(error instanceof DOMException && error.name === 'QuotaExceededError')
    )
      throw error;
    writeHistory(storage, session(true));
  }
}

export function deleteThread(
  thread: ChatThread,
  browser: { sessionStorage: HistoryStorage; localStorage: HistoryStorage },
  now = Date.now(),
): 'device' | 'tab' | 'changed' | null {
  let failure: 'device' | 'tab' = 'device';
  try {
    // Deletion has the same version check as unchecking Save in a stale tab.
    const device = thread.saved ? readHistory(browser.localStorage).raw : null;
    const removal = (raw: string) => updateThreads([], thread, raw, 'unsave', now);
    const update = device === null ? null : removal(device);
    if (update?.failed) return 'changed';

    // Remove the cached copy first. A blocked tab write must leave the device copy intact.
    failure = 'tab';
    const tab = decode(readHistory(browser.sessionStorage).raw, false, now);
    if (!tab.version && !tab.legacy) return 'tab';
    const remaining = tab.threads.filter((entry) => entry.id !== thread.id);
    if (remaining.length !== tab.threads.length)
      writeTabHistory(browser.sessionStorage, {
        threads: remaining,
        session(compact) {
          if (!compact) return writeThreads(remaining, tab.activeId, false, now);
          const copies =
            update?.threads ?? decode(readHistory(browser.localStorage).raw, true, now).threads;
          const saved = new Map(copies.map((copy) => [copy.id, copy]));
          return serializeThreads(remaining, tab.activeId, false, now, new Set(), saved);
        },
      });

    failure = 'device';
    if (update?.local) {
      // Without Web Locks a different tab can save while we rewrite the tab history.
      const current = readHistory(browser.localStorage).raw;
      const latest = current === device ? update : removal(current);
      if (latest.failed) return 'changed';
      if (latest.local) writeHistory(browser.localStorage, latest.local);
    }
    return null;
  } catch {
    return failure;
  }
}

function serializeThreads(
  threads: ChatThread[],
  activeId: string | null,
  savedOnly: boolean,
  now: number,
  canonicalUrls: Set<string>,
  device?: ReadonlyMap<string, ChatThread>,
): string {
  const clean = threads
    .filter(
      (thread) =>
        /^[A-Za-z0-9_-]{1,80}$/.test(thread.id) &&
        current(thread.updatedAt, now) &&
        (!savedOnly || thread.saved),
    )
    .sort(historyPriority(activeId))
    .slice(0, THREAD_LIMIT);
  // Keep the selection even when the device can supply the selected conversation.
  const entries = device
    ? clean.filter((thread) => {
        const copy = device.get(thread.id);
        return !thread.saved || !copy || !matchesDevice(thread, copy, canonicalUrls);
      })
    : clean;
  const history = {
    version: 3,
    activeId: clean.some((thread) => thread.id === activeId) ? activeId : null,
    threads: entries.map((thread) => storedThread(thread, canonicalUrls)),
  };
  if (!device) {
    const raw = JSON.stringify(history);
    if (raw.length <= MAX_HISTORY_CHARS) return raw;
  }
  if (!savedOnly) {
    // Only citations and Markdown destinations consume source metadata when replaying a turn.
    for (const thread of history.threads) {
      if (thread.saved) continue;
      for (const turn of thread.turns) {
        if (!turn.sources || turn.content.includes('](')) continue;
        turn.sources = turn.sources.filter((source) => turn.content.includes(`[${source.id}]`));
        for (const source of turn.sources) delete source.links;
      }
    }
    const raw = JSON.stringify(history);
    if (raw.length <= MAX_HISTORY_CHARS) return raw;
  }
  throw new RangeError('Conversations exceed the history size limit');
}
