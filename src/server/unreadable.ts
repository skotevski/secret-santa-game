import path from 'node:path';
import { currentPointerPath, journalsDir, type UnreadableSave } from './journal';

/** What to do about the save of a board test that can't be opened. Nothing of it has been changed. */
export function unreadable(problem: UnreadableSave, dataDir: string, port: number): string {
  const from = (file: string) => path.relative(process.cwd(), file);
  return `The match saved on port ${port} can't be opened, so nothing was started and its files were left as they are.
  ${problem.message}
To play something else meanwhile, choose another port, such as  --port ${port + 1}
To give this match up and start over on this port, add  --fresh
To try to rescue it, copy ${from(dataDir)} first. The matches are in ${from(journalsDir(dataDir))}, and ${from(currentPointerPath(dataDir))} names the current one, like this: {"file":"ABCD-1234567890.jsonl"}`;
}
