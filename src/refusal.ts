// How a planner says no (ADR-095). An error the command line causes on its
// own (options that do not go together, a key a command does not take) is
// a usage error: the CLI exits with 2 and shows the usage. Any other error
// is a refusal by the state of the bundle or of a document: the CLI exits
// with 1 and shows only the message, whose advice the usage would bury.
export function usageError(message: string): { error: string; usage: true } {
  return { error: message, usage: true };
}

export function isUsageError(failure: { error: string }): boolean {
  return (failure as { usage?: unknown }).usage === true;
}
