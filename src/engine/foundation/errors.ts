/** A rule refused an action. `code` goes back to the phone; nothing about the match changes. */
export class RuleError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function rule(condition: unknown, code: string): asserts condition {
  if (!condition) throw new RuleError(code);
}
