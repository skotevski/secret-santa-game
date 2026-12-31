import type { Rules } from '../shared/config';
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { MatchInput, MatchState } from '../engine/match';
import type { PlaytestSetup } from '../shared/playtest';
import type { HostCommand, PlayerCommand, PlayerId } from '../shared/types';
import type { RememberedGames } from './catalogue';

/**
 * Journal: one JSON-lines file per room, replayed on startup so a server crash or restart
 * doesn't lose the room. See README "Persistence" for the on-disk layout.
 */

export const JOURNAL_FORMAT = 1;

export interface JournalHeader {
  kind: 'header';
  format: number;
  roomCode: string;
  /** Undefined when the room's rng is a test `script` (see `scripted`) — not replayable. */
  seed?: number;
  /** True for rooms created with a scripted RNG queue (tests). Never replayed. */
  scripted: boolean;
  debug: boolean;
  /** Rule overrides the room was created with (tests), applied on top of RULES when replaying. */
  rules?: Partial<Rules>;
  /** Greybox match rooms only: the `MATCH_RULES.version` that wrote the entries. Absent for the original game. */
  matchVersion?: string;
  /** Greybox match rooms only: the minigames the room may use, and the code that opened it. */
  minigames?: RememberedGames;
  /** The test scenario the room was opened with. Absent for ordinary play. */
  scenario?: string;
  /** Set when the room was opened to try one minigame. Absent for ordinary play. */
  playtest?: PlaytestSetup;
  /** Command ids of recent new-room requests, ending with the one that opened this room. Absent in older saves. */
  openedBy?: string[];
  createdAt: number;
}

/**
 * Greybox match rooms store accepted inputs only, written before each one takes effect, with a full
 * checkpoint every so often. Restoring uses the last checkpoint plus the inputs after it.
 */
export type MatchJournalEntry = MatchInput | { kind: 'checkpoint'; state: MatchState };

export type JournalEntry =
  | { kind: 'join'; now: number; name: string; token: string }
  | { kind: 'hostConnected'; now: number; connected: boolean }
  | { kind: 'playerConnected'; now: number; playerId: PlayerId; connected: boolean }
  | { kind: 'hostCommand'; now: number; commandId: string; command: HostCommand }
  | { kind: 'playerCommand'; now: number; playerId: PlayerId; commandId: string; command: PlayerCommand }
  | { kind: 'tick'; now: number };

export type JournalLine = JournalHeader | JournalEntry | MatchJournalEntry;

const KEEP_JOURNALS = 5;
/**
 * Saves that this version can't open. They are in a folder of their own because every version of the game, also an older
 * one, only ever deletes files directly in `journals/`. Nothing here is deleted by itself.
 */
const KEPT_DIR = 'kept';

export function journalsDir(dataDir: string): string {
  return path.join(dataDir, 'journals');
}

export function currentPointerPath(dataDir: string): string {
  return path.join(dataDir, 'current.json');
}

export function hostKeyPath(dataDir: string): string {
  return path.join(dataDir, 'host-key');
}

function ensureDataDir(dataDir: string): void {
  mkdirSync(journalsDir(dataDir), { recursive: true });
}

/** Reads (or generates and persists) the fixed host key, so the saved host link survives a restart. */
export function resolveHostKey(dataDir: string, envKey: string | undefined, makeKey: () => string): string {
  if (envKey) return envKey;
  ensureDataDir(dataDir);
  const file = hostKeyPath(dataDir);
  if (existsSync(file)) {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing) return existing;
  }
  const key = makeKey();
  writeFileSync(file, key, { mode: 0o600 });
  return key;
}

/** Appends journal lines synchronously (a crash loses at most the last write). */
export class Journal {
  constructor(readonly filePath: string) {}

  append(line: JournalLine): void {
    const text = `${JSON.stringify(line)}\n`;
    const size = existsSync(this.filePath) ? statSync(this.filePath).size : 0;
    try {
      appendFileSync(this.filePath, text);
    } catch (err) {
      // A full disk can leave half a line behind, which would corrupt whatever is written next.
      if (existsSync(this.filePath)) truncateSync(this.filePath, size);
      throw err;
    }
  }
}

/**
 * Starts a fresh journal file for a new room and makes it the "current" one, pruning old journals. `opens` says whether
 * this version could open a save. One that it can't is kept.
 */
export function startNewJournal(dataDir: string, header: Omit<JournalHeader, 'kind' | 'format'>, opens?: (header: JournalHeader) => boolean): Journal {
  ensureDataDir(dataDir);
  const file = `${header.roomCode}-${header.createdAt}.jsonl`;
  const full = path.join(journalsDir(dataDir), file);
  const journal = new Journal(full);
  journal.append({ kind: 'header', format: JOURNAL_FORMAT, ...header });
  // Swap the pointer in one step so a crash here can't leave it unreadable.
  const pointer = currentPointerPath(dataDir);
  writeFileSync(`${pointer}.tmp`, JSON.stringify({ file }));
  renameSync(`${pointer}.tmp`, pointer);
  pruneJournals(dataDir, KEEP_JOURNALS, opens);
  return journal;
}

/** Keeps the most recent journals (by embedded timestamp) and deletes the rest. Ignores `.bad` files. */
export function pruneJournals(dataDir: string, keep = KEEP_JOURNALS, opens?: (header: JournalHeader) => boolean): void {
  const dir = journalsDir(dataDir);
  if (!existsSync(dir)) return;
  const locked = new Set(opens ? readdirSync(dir).filter((f) => f.endsWith('.jsonl') && !canOpen(path.join(dir, f), opens)) : []);
  for (const f of locked) keepAside(path.join(dir, f));
  const withTime = readdirSync(dir)
    // Even if one couldn't be moved, it neither counts nor goes.
    .filter((f) => f.endsWith('.jsonl') && !locked.has(f))
    .map((f) => {
      const m = /-(\d+)\.jsonl$/.exec(f);
      return { f, t: m ? Number(m[1]) : statSync(path.join(dir, f)).mtimeMs };
    })
    .sort((a, b) => b.t - a.t);
  for (const { f } of withTime.slice(keep)) {
    try {
      rmSync(path.join(dir, f), { force: true });
    } catch {
      /* ignore */
    }
  }
}

/** Reads only the first line. A file without a proper one was never going to open, so it is treated like any other. */
function canOpen(filePath: string, opens: (header: JournalHeader) => boolean): boolean {
  try {
    const header = JSON.parse(firstLine(filePath)) as JournalHeader;
    return header.kind !== 'header' || opens(header);
  } catch {
    return true;
  }
}

function firstLine(filePath: string): string {
  const file = openSync(filePath, 'r');
  try {
    const parts: Buffer[] = [];
    for (;;) {
      const part = Buffer.alloc(16_384);
      const size = readSync(file, part);
      const end = part.subarray(0, size).indexOf(0x0a);
      parts.push(part.subarray(0, end < 0 ? size : end));
      if (end >= 0 || size === 0) return Buffer.concat(parts).toString('utf8');
    }
  } finally {
    closeSync(file);
  }
}

/** Moves a save that this version can't open to where nothing deletes it. Returns where it is now. */
export function keepAside(filePath: string): string {
  const kept = path.join(path.dirname(filePath), KEPT_DIR, path.basename(filePath));
  // Already there: an older version was told to open it from there.
  if (path.basename(path.dirname(filePath)) === KEPT_DIR) return filePath;
  try {
    mkdirSync(path.dirname(kept), { recursive: true });
    if (existsSync(kept)) return filePath;
    renameSync(filePath, kept);
    return kept;
  } catch {
    return filePath;
  }
}

export interface LoadedJournal {
  header: JournalHeader;
  entries: JournalEntry[];
}

/**
 * Reads a journal file. Tolerates a truncated last line (a crash mid-write): it's silently dropped.
 * A malformed line anywhere else throws, since that means real corruption.
 */
export function readJournal(filePath: string): LoadedJournal {
  const raw = readFileSync(filePath, 'utf8');
  const lines = raw.split('\n');
  const records: JournalLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line) as JournalLine);
    } catch (err) {
      const isLast = lines.slice(i + 1).every((l) => !l.trim());
      if (isLast) break; // truncated last write; ignore it
      throw new Error(`corrupt journal ${filePath} at line ${i + 1}: ${(err as Error).message}`);
    }
  }
  const [header, ...entries] = records;
  if (!header || header.kind !== 'header') throw new Error(`journal ${filePath} has no header`);
  return { header, entries: entries as JournalEntry[] };
}

/**
 * Drops an unfinished last line (a crash mid-write) before anything is appended. Otherwise the next entry
 * would join onto it and the journal would be unreadable at the following restart.
 */
export function repairTail(filePath: string): void {
  const raw = readFileSync(filePath);
  if (raw.length === 0 || raw.at(-1) === 0x0a) return;
  const start = raw.lastIndexOf(0x0a) + 1;
  try {
    JSON.parse(raw.subarray(start).toString('utf8'));
    appendFileSync(filePath, '\n');
  } catch {
    truncateSync(filePath, start);
  }
}

/** There is a save, and it can't be opened. */
export class UnreadableSave extends Error {}

/**
 * The current save, or null only if there has never been one. Everything else that is wrong with it throws
 * `UnreadableSave`, so whoever asks can leave it alone instead of starting over. It never changes a file.
 */
export function readCurrentJournal(dataDir: string): { file: string; loaded: LoadedJournal } | null {
  const pointer = currentPointerPath(dataDir);
  let text: string;
  try {
    text = readFileSync(pointer, 'utf8');
  } catch (err) {
    if ((err as { code?: string }).code === 'ENOENT') return null;
    throw new UnreadableSave(`${pointer} can't be read: ${(err as Error).message}`);
  }
  let name: unknown;
  try {
    name = (JSON.parse(text) as { file?: unknown } | null)?.file;
  } catch {
    /* told below */
  }
  if (typeof name !== 'string' || !name) throw new UnreadableSave(`${pointer} doesn't say which match is the current one`);
  const file = path.join(journalsDir(dataDir), name);
  try {
    return { file, loaded: readJournal(file) };
  } catch (err) {
    throw new UnreadableSave((err as { code?: string }).code === 'ENOENT' ? `${file} is missing` : `${file} can't be read: ${(err as Error).message}`);
  }
}

/** Reads the "current" pointer and loads that room's journal, or returns null if there is none it can use. */
export function loadCurrentJournal(dataDir: string): { file: string; loaded: LoadedJournal } | null {
  const pointer = currentPointerPath(dataDir);
  if (!existsSync(pointer)) return null;
  let file: string;
  try {
    ({ file } = JSON.parse(readFileSync(pointer, 'utf8')) as { file: string });
  } catch {
    return null;
  }
  const full = path.join(journalsDir(dataDir), file);
  if (!existsSync(full)) return null;
  try {
    repairTail(full);
    return { file: full, loaded: readJournal(full) };
  } catch (err) {
    console.error(`Saved room ${full} can't be read. Moving it aside:`, err);
    quarantine(full);
    return null;
  }
}

/** Moves a corrupt/incompatible journal aside so the server never crash-loops on it. */
export function quarantine(filePath: string): void {
  try {
    renameSync(filePath, `${filePath}.bad-${Date.now()}`);
  } catch {
    /* best effort */
  }
}
