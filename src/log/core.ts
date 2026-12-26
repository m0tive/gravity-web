/**
 * The log of one run of the page, and the two before it: a bounded ring of short entries, saved as
 * it grows so that it is there after the page is killed without warning. No React, no page.
 */
import { getLogStores, type LogStore } from '../storage.ts';
import { scrub } from './scrub.ts';

export const MAX_ENTRIES = 300;
export const MAX_CHARS = 60_000;
/** This run and the ones before it. */
export const KEPT_RUNS = 3;
/** How long a frequent entry may wait to be saved. */
export const BATCH_MS = 1000;
const MAX_TEXT = 1200;

export type Data = Record<string, unknown>;

export interface Log {
  /** Begin saving. `info` says what this run is. Before this, entries are only held. */
  start(info: Data): void;
  /** Saved at once. */
  note: (kind: string, data?: Data) => void;
  /** Saved within a second, with whatever else has come. */
  noteLater: (kind: string, data?: Data) => void;
  /** The page is being put away, or has come back from that. */
  end(how: 'pagehide' | null): void;
  flush(): void;
  /**
   * The run before this one stopped just now with a game on. Null once a game is started here, or
   * if there is nothing to say.
   */
  interrupted(): Interrupted | null;
  forgetInterrupted(): void;
  /** Everything there is, for a person to read. */
  report(): string;
}

export interface Interrupted {
  newBuild: boolean;
}

/** How long after its last sign of life a run's end is still news. */
export const RECENT_MS = 120_000;

interface Head {
  started: number;
  /** When it was last saved: the last sign of life. */
  seen: number;
  end: 'pagehide' | null;
  dropped: number;
  info: Data;
}

/** An entry: ms since the start, kind, data, and how many times over (0 for once). */
type Entry = [number, string, Data | null, number];

interface Run {
  head: Head;
  entries: Entry[];
}

export interface LogOptions {
  now?: () => number;
  later?: (fn: () => void, ms: number) => void;
  /** More to put in an entry of this kind. It does not stop repeats being counted. */
  context?: (kind: string) => Data | undefined;
}

const clean = (_: string, value: unknown) =>
  typeof value === 'string' ? scrub(value.slice(0, MAX_TEXT)) : value;

function parse(text: string): Run | null {
  const [first = '', ...rest] = text.split('\n');
  try {
    const head = JSON.parse(first) as Head;
    if (typeof head.started !== 'number') return null;
    return { head, entries: rest.map((line) => JSON.parse(line) as Entry) };
  } catch {
    return null;
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** By hand, so that the log never depends on the locale's formatting. */
const clock = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

const day = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${clock(ms)}`;
};

const value = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

const pairs = (data?: Data | null) =>
  Object.entries(data ?? {})
    .map(([key, v]) => `${key}=${value(v)}`)
    .join('  ')
    // A stack keeps its lines, set in from the entries.
    .replace(/\n/g, '\n      ');

function line(run: Run, [t, kind, data, times]: Entry): string {
  const at = `+${(t / 1000).toFixed(1)}s`.padStart(9);
  const again = times ? `  (x${times})` : '';
  return `${at}  ${clock(run.head.started + t)}  ${kind}  ${pairs(data)}${again}`.trimEnd();
}

/** How a run that is over came to its end. */
export function ending(run: Run): string {
  if (run.head.end === 'pagehide') return 'closed cleanly (pagehide)';
  // Not the note on the run before, which would quote runs within runs.
  const last = run.entries.filter((entry) => entry[1] !== 'previous run').at(-1);
  const beat = run.entries.filter((entry) => entry[1] === 'beat').at(-1);
  return [
    `ended without warning; last sign of life ${clock(run.head.seen)}`,
    last ? `last entry: ${line(run, last).trim().split('\n')[0]!.slice(0, 160)}` : 'nothing noted',
    beat ? `last heartbeat: ${clock(run.head.started + beat[0])}` : 'no heartbeat',
  ].join('; ');
}

/** Whether a game was on, not left and not over, when the run stopped. */
function midGame({ head, entries }: Run): boolean {
  // What a page does on its way out (hidden, so paused) says nothing of what the player did.
  const out =
    head.end === 'pagehide' ? entries.map((entry) => entry[1]).lastIndexOf('pagehide') : -1;
  for (let i = (out < 0 ? entries.length : out) - 1; i >= 0; i--) {
    const [, kind, data] = entries[i]!;
    if (kind === 'beat' || kind === 'match start') return true;
    if (kind === 'solo') return data?.phase === 'playing' || data?.phase === 'paused';
    if (kind === 'match screen') return data?.screen !== 'end' && data?.screen !== 'broken';
    if (['solo opened', 'solo closed', 'match closed', 'left game', 'left room'].includes(kind)) {
      return false;
    }
  }
  return false;
}

export function createLog(options: LogOptions = {}): Log {
  const now = options.now ?? Date.now;
  const later = options.later ?? ((fn, ms) => void setTimeout(fn, ms));
  const head: Head = { started: now(), seen: now(), end: null, dropped: 0, info: {} };
  /** Each entry as it is saved, so that saving is only joining them up. */
  const lines: string[] = [];
  let size = 0;
  let last: { kind: string; data: string; saved: Data | null; t: number; times: number } | null =
    null;
  let id: string | null = null;
  let waiting = false;
  let stores: LogStore[] = [];
  /** Where the last save went: the first store that took it, or null. */
  let savedIn: string | null = null;
  let foundIn: string[] = [];
  let older: Run[] = [];
  let olderIds: string[] = [];
  let cut: Interrupted | null = null;

  const text = () => [JSON.stringify(head), ...lines].join('\n');

  function save(store: LogStore, id: string, all: string): boolean {
    if (store.set(id, all)) return true;
    // Full: the old runs make room. They are in memory still, for the report.
    olderIds.forEach((old) => store.remove(old));
    return store.set(id, all);
  }

  function flush(): void {
    if (id === null) return;
    head.seen = now();
    const all = text();
    savedIn = stores.find((store) => save(store, id!, all))?.name ?? null;
  }

  function add(kind: string, data?: Data): void {
    if (kind === 'match start' || (kind === 'solo' && data?.phase === 'playing')) cut = null;
    const body = data ? JSON.stringify(data, clean) : '';
    // The same thing over and over (an error in every frame) is one entry, counted.
    if (last && last.kind === kind && last.data === body) {
      last.times++;
      size -= lines.pop()!.length;
    } else {
      const more = options.context?.(kind);
      const saved = (data || more) && { ...data, ...more };
      last = {
        kind,
        data: body,
        saved: saved ? (JSON.parse(JSON.stringify(saved, clean)) as Data) : null,
        t: now() - head.started,
        times: 1,
      };
    }
    lines.push(JSON.stringify([last.t, kind, last.saved, last.times > 1 ? last.times : 0]));
    size += lines.at(-1)!.length;
    while (lines.length > MAX_ENTRIES || size > MAX_CHARS) {
      size -= lines.shift()!.length;
      head.dropped++;
    }
  }

  function noteLater(kind: string, data?: Data): void {
    add(kind, data);
    if (waiting || id === null) return;
    waiting = true;
    later(() => {
      waiting = false;
      flush();
    }, BATCH_MS);
  }

  function note(kind: string, data?: Data): void {
    const repeat = last?.kind === kind && last.data === (data ? JSON.stringify(data, clean) : '');
    if (repeat) noteLater(kind, data);
    else {
      add(kind, data);
      flush();
    }
  }

  /** Read back what earlier runs saved, keep the newest and clear the rest away. */
  function recall(): void {
    const found = new Map<string, { run: Run; from: string }>();
    for (const store of stores) {
      for (const old of store.ids()) {
        const run = parse(store.get(old) ?? '');
        const had = found.get(old);
        if (!run) store.remove(old);
        // A store may have missed the last saves: the latest copy wins.
        else if (!had || run.head.seen > had.run.head.seen) {
          found.set(old, { run, from: store.name });
        }
      }
    }
    const newest = [...found].sort(([, a], [, b]) => b.run.head.started - a.run.head.started);
    for (const [old] of newest.slice(KEPT_RUNS - 1)) stores.forEach((store) => store.remove(old));
    const kept = newest.slice(0, KEPT_RUNS - 1).reverse();
    olderIds = kept.map(([old]) => old);
    older = kept.map(([, { run }]) => run);
    foundIn = [...new Set(kept.map(([, { from }]) => from))];
  }

  function start(info: Data): void {
    if (id !== null) return;
    head.info = JSON.parse(JSON.stringify(info)) as Data;
    stores = getLogStores();
    recall();
    id = `${head.started}-${Math.floor(Math.random() * 1e6)}`;
    const previous = older.at(-1);
    const was = previous?.head.info.build;
    if (previous && now() - previous.head.seen < RECENT_MS && midGame(previous)) {
      cut = { newBuild: was !== head.info.build };
    }
    note('previous run', {
      ended: previous ? ending(previous) : 'none kept',
      // A new version of the page reloads it for whoever has it open.
      ...(previous &&
        was !== head.info.build && {
          buildChanged: `${value(was)} -> ${value(head.info.build)}: an update may be why`,
        }),
    });
  }

  function report(): string {
    const own = parse(text())!;
    const runs = [...older, own];
    const out = [
      'Gravity Web debug log',
      `Made ${day(now())}.`,
      savedIn
        ? `Saved in: ${savedIn}.`
        : 'Saved NOWHERE (storage refused): anything before a reload is lost.',
      older.length > 0
        ? `Earlier runs found: ${older.length} (in ${foundIn.join(', ')}).`
        : 'Earlier runs found: NONE. A first visit, or what was saved did not last: this is not proof that nothing happened.',
      'No addresses, names or game codes are in it.',
    ];
    runs.forEach((run, index) => {
      const current = run === own;
      out.push(
        '',
        `=== Run ${index + 1} of ${runs.length}${current ? ' (this one)' : ''}: started ${day(run.head.started)}`,
        ...(current ? [] : [`ended: ${ending(run)}`]),
        `page: ${pairs(run.head.info)}`,
        ...(run.head.dropped ? [`(${run.head.dropped} older entries dropped)`] : []),
        ...run.entries.map((entry) => line(run, entry)),
      );
    });
    return `${out.join('\n')}\n`;
  }

  return {
    start,
    note,
    noteLater,
    end(how) {
      head.end = how;
      flush();
    },
    flush,
    interrupted: () => cut,
    forgetInterrupted() {
      cut = null;
    },
    report,
  };
}
