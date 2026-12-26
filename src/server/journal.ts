import type { Rules } from '../shared/config';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { MatchInput, MatchState } from '../engine/match';
import type { HostCommand, PlayerCommand, PlayerId } from '../shared/types';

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
  /** The test scenario the room was opened with. Absent for ordinary play. */
  scenario?: string;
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

/** Starts a fresh journal file for a new room and makes it the "current" one, pruning old journals. */
export function startNewJournal(dataDir: string, header: Omit<JournalHeader, 'kind' | 'format'>): Journal {
  ensureDataDir(dataDir);
  const file = `${header.roomCode}-${header.createdAt}.jsonl`;
  const full = path.join(journalsDir(dataDir), file);
  const journal = new Journal(full);
  journal.append({ kind: 'header', format: JOURNAL_FORMAT, ...header });
  // Swap the pointer in one step so a crash here can't leave it unreadable.
  const pointer = currentPointerPath(dataDir);
  writeFileSync(`${pointer}.tmp`, JSON.stringify({ file }));
  renameSync(`${pointer}.tmp`, pointer);
  pruneJournals(dataDir);
  return journal;
}

/** Keeps the most recent journals (by embedded timestamp) and deletes the rest. Ignores `.bad` files. */
export function pruneJournals(dataDir: string, keep = KEEP_JOURNALS): void {
  const dir = journalsDir(dataDir);
  if (!existsSync(dir)) return;
  const withTime = readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl'))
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
