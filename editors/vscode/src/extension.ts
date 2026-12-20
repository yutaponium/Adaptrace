// The Adaptrace extension for VS Code (ADR-125): after a save, run the
// adaptrace CLI on the bundle and show what it finds in the Problems panel,
// the status bar, and as marks on the documents in the Explorer and tabs.
// It writes nothing by itself: what to record is for a person to decide
// (design principle 6), and every check is the CLI's (ADR-026). The record
// Quick Fix (ADR-130) runs review or stamp once the person approved the
// CLI's preview.
import {
  type ChildProcess,
  type ExecFileOptionsWithStringEncoding,
  execFile,
} from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  win32,
} from "node:path";
import * as vscode from "vscode";
import { cliEnv, NOT_FOUND, resolveCommand } from "./command";
import {
  acksOf,
  changedDependenciesOf,
  choiceFor,
  mergeRecordable,
  parsePreview,
  parseWritten,
  quickFixSupport,
  type Recordable,
  type RecordChoice,
  type RecordPreview,
  type ReviewRequest,
  recordArgs,
  requestsOf,
  writeArgs,
} from "./record";
import {
  ADDED,
  adviceOf,
  BADGES,
  bundleRelative,
  featuresOf,
  type Issue,
  type MarkKind,
  markOf,
  marksOf,
  markTooltip,
  parseIssues,
  parseStale,
  parseUnrecorded,
  problemText,
  type RecordCommand,
  type StaleDocument,
  type Summary,
  statusText,
  summarize,
  TO_RECORD,
  type UnrecordedResult,
} from "./report";

const DEBOUNCE_MS = 400;
// How long a run of unrecorded may take: one that hangs (a slow mount)
// is stopped, so that the runs queued behind it go on.
const UNRECORDED_TIMEOUT_MS = 60_000;

// What to do about an issue the Problems panel shows by its short line,
// shown on hover (adviceHover).
interface Advice {
  range: vscode.Range;
  code: string;
  advice: string;
}

// The advice of the issues at a position, as a hover beside the issues'
// own lines that VS Code shows there.
function adviceHover(
  found: readonly Advice[],
  position: vscode.Position,
): vscode.Hover | undefined {
  const here = found.filter((a) => a.range.contains(position));
  if (here.length === 0) return undefined;
  const text = new vscode.MarkdownString();
  for (const [n, { code, advice }] of here.entries()) {
    if (n > 0) text.appendMarkdown("\n\n---\n\n");
    text.appendMarkdown("**Adaptrace** ");
    // As text: the advice has <document> and other characters Markdown
    // would read.
    text.appendText(`(${code}): ${advice}`);
  }
  return new vscode.Hover(text);
}
const MAX_BUFFER = 64 * 1024 * 1024;

interface Run {
  stdout: string;
  stderr: string;
}

// Runs the CLI. A non-zero exit with output is a result (validate exits 1
// when it finds errors); no output, or no command, is a failure.
function runCli(
  command: string,
  args: string[],
  cwd: string,
  started: (child: ChildProcess) => void,
): Promise<Run> {
  return new Promise((done, fail) => {
    // execFile passes detached on to spawn, though its type leaves it out.
    const options: ExecFileOptionsWithStringEncoding = {
      encoding: "utf8",
      cwd,
      env: cliEnv(),
      maxBuffer: MAX_BUFFER,
      windowsHide: true,
      // A process group of its own on POSIX, stopped whole (stop).
      ...{ detached: process.platform !== "win32" },
    };
    // Started without a shell, by its absolute path (resolveCommand).
    const child = execFile(
      resolveCommand(command),
      args,
      options,
      (error, stdout, stderr) => {
        if (error && (typeof error.code !== "number" || stdout.trim() === "")) {
          fail(Object.assign(error, { stderr }));
          return;
        }
        done({ stdout, stderr });
      },
    );
    started(child);
  });
}

// Stops a run. On Windows the installed command may be a shim that starts
// the CLI as its own child: the whole tree is stopped.
function stop(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (child.pid === undefined) return;
  if (process.platform === "win32") {
    // By its absolute path: a name would be looked up in the current
    // directory of the extension host first, which may be the workspace.
    const root = process.env.SystemRoot ?? "C:\\Windows";
    execFile(
      win32.join(root, "System32", "taskkill.exe"),
      ["/pid", String(child.pid), "/t", "/f"],
      { env: cliEnv(), windowsHide: true },
      () => {},
    );
    return;
  }
  // The CLI runs in a process group of its own (runCli): a wrapper script
  // that starts bun without exec is stopped with what it started.
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill();
  }
}

// Where the CLI runs: not the workspace, so that no program it looks up by
// name (bun, git) is found there, and bun reads no bunfig.toml or .env of
// the repository. It gets the bundle as an absolute path, and runs git
// with -C. The extension's own directory of this user, made again if it
// was removed. Never a shared directory such as /tmp, where others may
// put those files: the check fails when it cannot be made.
function runDirectory(storage: string): string {
  try {
    mkdirSync(storage, { recursive: true });
  } catch (error) {
    throw new Error(
      `cannot make the directory the adaptrace command runs in, ${storage}: ${(error as Error).message}`,
    );
  }
  return storage;
}

// --backlog for the folder's backlog/, when it is a directory. The CLI
// takes the Backlog.md directory (done states) from where it runs by
// default, which is not the folder here. Given only when it is there: a
// missing one given is warned of.
function backlogArgs(folder: string): string[] {
  const dir = resolve(folder, "backlog");
  try {
    return statSync(dir).isDirectory() ? ["--backlog", dir] : [];
  } catch {
    return [];
  }
}

// Paths compared as the file system does: Windows and macOS ignore case.
function samePath(a: string, b: string): boolean {
  return pathKey(a) === pathKey(b);
}

function pathKey(path: string): string {
  const fold = process.platform === "win32" || process.platform === "darwin";
  return fold ? path.toLowerCase() : path;
}

const MARK_COLORS: Record<MarkKind, string> = {
  added: "adaptrace.addedDocumentForeground",
  "to-record": "adaptrace.editedDocumentForeground",
  stale: "adaptrace.staleDocumentForeground",
};

// The marks of the documents, in the Explorer and on the tabs: the badge
// and color of the first mark (marksOf), and every mark in the tooltip.
class Marks implements vscode.FileDecorationProvider, vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<vscode.Uri[]>();
  readonly onDidChangeFileDecorations = this.emitter.event;

  // What the checkers found, by pathKey of the file.
  constructor(private readonly find: (key: string) => MarkKind[] | undefined) {}

  provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
    if (uri.scheme !== "file") return undefined;
    const kinds = this.find(pathKey(uri.fsPath));
    const first = kinds?.[0];
    if (kinds === undefined || first === undefined) return undefined;
    const decoration = new vscode.FileDecoration(
      BADGES[first],
      markTooltip(kinds),
      new vscode.ThemeColor(MARK_COLORS[first]),
    );
    // The folders above show the color too, so that a marked document in
    // a closed folder is seen.
    decoration.propagate = true;
    return decoration;
  }

  changed(paths: Iterable<string>): void {
    const uris = [...paths].map((p) => vscode.Uri.file(p));
    if (uris.length > 0) this.emitter.fire(uris);
  }

  dispose(): void {
    this.emitter.dispose();
  }
}

function isInside(dir: string, path: string): boolean {
  const rel = relative(dir, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

// The bundle of one workspace folder, and what was last found in it.
class BundleChecker implements vscode.Disposable {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private children: ChildProcess[] = [];
  private generation = 0;
  private shown: vscode.Uri[] = [];
  private readonly watcher: vscode.FileSystemWatcher;
  summary: Summary | undefined;
  // The marked documents, by pathKey: their absolute path, relative path
  // in the bundle, and marks.
  marks = new Map<
    string,
    { path: string; relative: string; kinds: MarkKind[] }
  >();
  failed = false;
  // The advice of the issues shown, by pathKey of the file.
  advices = new Map<string, Advice[]>();
  // The documents the Quick Fix may record, by pathKey of the file.
  recordables = new Map<string, Recordable>();
  // Whether the CLI has what the Quick Fix needs (info's features):
  // undefined until a check asked it.
  quickFix: boolean | undefined;
  // Why the Quick Fix is off, as last told in the output.
  private quickFixReason: string | undefined;
  // Set by dispose: a check still awaited (the Quick Fix) shows nothing.
  private disposed = false;
  // The files no document records (specs/002-unrecorded-files): the last
  // list, or the refusal about it; undefined before the first, or while
  // the CLI lacks the command.
  unrecorded: UnrecordedResult | undefined;
  // The last run of unrecorded failed (not a refusal about the list).
  unrecordedFailed = false;
  // Whether the CLI has unrecorded (info's features), and why not, as
  // last told in the output.
  private unrecordedOn: boolean | undefined;
  private unrecordedReason: string | undefined;
  private unrecordedTimer: ReturnType<typeof setTimeout> | undefined;
  private unrecordedChildren: ChildProcess[] = [];
  private unrecordedGeneration = 0;
  // A run of unrecorded is under way, and another is to follow it.
  private unrecordedRunning = false;
  private unrecordedAgain = false;
  // Children given up on at the limit that have not exited yet: no run
  // starts while one is there, so a stalled mount leaves one, not one a
  // minute. Stopped again on dispose.
  private readonly abandoned = new Set<ChildProcess>();
  // Files created or removed anywhere under the root the CLI listed from:
  // only unrecorded runs again then, not validate (FR-010).
  private folderWatcher: vscode.FileSystemWatcher | undefined;
  private watchedRoot: string | undefined;
  // Told once in the output that only the bundle is looked in.
  private toldBundleOnly = false;
  // The paths not read, as last told in the output.
  private toldUnreadable = "";

  constructor(
    readonly folder: vscode.WorkspaceFolder,
    readonly bundleDir: string,
    private readonly diagnostics: vscode.DiagnosticCollection,
    private readonly output: vscode.OutputChannel,
    private readonly changed: () => void,
    // Told the files whose marks may have changed.
    private readonly marked: (paths: Iterable<string>) => void,
    // Where the CLI runs (runDirectory), each time it runs.
    private readonly runDir: () => string,
  ) {
    // Files added, removed or written under the bundle, by anyone: what is
    // shown is only read from the CLI, so a write by an agent may show too.
    this.watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(bundleDir), "**/*"),
    );
    const later = () => this.schedule();
    this.watcher.onDidCreate(later);
    this.watcher.onDidChange(later);
    this.watcher.onDidDelete(later);
  }

  // Watches the root the CLI listed from, made again when it moves.
  private watchRoot(root: string): void {
    if (this.folderWatcher !== undefined && this.watchedRoot === root) return;
    this.folderWatcher?.dispose();
    this.watchedRoot = root;
    this.folderWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(root), "**/*"),
    );
    // Any file created or removed, and a .gitignore changed, as the CLI
    // reads it; but nothing below .git, where git keeps writing, nor
    // node_modules: the CLI lists nothing there, so the list is the same.
    // A run more than needed is cheap; a missed one leaves the count wrong.
    const listLater = (uri: vscode.Uri, changed: boolean) => {
      // In the bundle, its own watcher runs the whole check, unrecorded
      // with it.
      if (isInside(this.bundleDir, uri.fsPath)) return;
      const parts = relative(root, uri.fsPath).split(/[\\/]/);
      if (parts.includes(".git") || parts.includes("node_modules")) return;
      if (changed && parts[parts.length - 1] !== ".gitignore") return;
      this.scheduleUnrecorded();
    };
    this.folderWatcher.onDidCreate((uri) => listLater(uri, false));
    this.folderWatcher.onDidDelete((uri) => listLater(uri, false));
    this.folderWatcher.onDidChange((uri) => listLater(uri, true));
  }

  // Stops what unrecorded runs or is scheduled to run: a result that
  // comes after is not shown.
  private stopUnrecorded(): void {
    if (this.unrecordedTimer !== undefined) clearTimeout(this.unrecordedTimer);
    this.unrecordedTimer = undefined;
    this.unrecordedGeneration++;
    for (const child of this.unrecordedChildren) stop(child);
    this.unrecordedChildren = [];
    this.unrecordedRunning = false;
    this.unrecordedAgain = false;
    for (const child of this.abandoned) stop(child);
  }

  scheduleUnrecorded(): void {
    if (this.disposed || this.unrecordedOn !== true) return;
    if (this.unrecordedTimer !== undefined) clearTimeout(this.unrecordedTimer);
    this.unrecordedTimer = setTimeout(() => {
      this.unrecordedTimer = undefined;
      void this.runUnrecorded();
    }, DEBOUNCE_MS);
  }

  // unrecorded --format json for this bundle, with no --root: the root
  // is the CLI's own (the bundle, or its parent that holds .git), and so
  // is the refusal of a root too wide (research R7).
  private unrecordedArgs(): string[] {
    return ["unrecorded", this.bundleDir, "--format", "json"];
  }

  // Runs unrecorded alone: after each check, and when files are created
  // or removed. A refusal about the list keeps what validate showed.
  private async runUnrecorded(): Promise<void> {
    if (this.disposed || this.unrecordedOn !== true) return;
    if (this.unrecordedTimer !== undefined) {
      clearTimeout(this.unrecordedTimer);
      this.unrecordedTimer = undefined;
    }
    // A run under way is let finish, and one more follows it: killed at
    // each change, runs would never finish while files keep changing.
    if (this.unrecordedRunning || this.abandoned.size > 0) {
      this.unrecordedAgain = true;
      return;
    }
    this.unrecordedRunning = true;
    const generation = ++this.unrecordedGeneration;
    const config = vscode.workspace.getConfiguration("adaptrace", this.folder);
    const command = config.get<string>("command") || "adaptrace";
    // The children of this run only: a timer of an earlier run stops
    // none of a later one's.
    const children: ChildProcess[] = [];
    this.unrecordedChildren = children;
    let timedOut = false;
    let limit: ReturnType<typeof setTimeout> | undefined;
    // Not waited on past the limit: a child stuck in a stalled mount may
    // not exit even when stopped, and the runs queued go on.
    const expired = new Promise<never>((_, fail) => {
      limit = setTimeout(() => {
        timedOut = true;
        for (const child of children) {
          stop(child);
          if (child.exitCode !== null || child.signalCode !== null) continue;
          this.abandoned.add(child);
          child.once("exit", () => {
            this.abandoned.delete(child);
            if (this.abandoned.size > 0 || !this.unrecordedAgain) return;
            this.unrecordedAgain = false;
            void this.runUnrecorded();
          });
        }
        fail(new Error("timed out"));
      }, UNRECORDED_TIMEOUT_MS);
    });
    try {
      const running = runCli(
        command,
        this.unrecordedArgs(),
        this.runDir(),
        (child) => children.push(child),
      );
      // Its end after the limit is of no one's concern.
      running.catch(() => {});
      const run = await Promise.race([running, expired]);
      if (generation !== this.unrecordedGeneration) return;
      const result = parseUnrecorded(run.stdout);
      const before = this.unrecorded;
      if (
        !result.ok &&
        (before === undefined || before.ok || before.message !== result.message)
      ) {
        this.output.appendLine(
          `The list of unrecorded files for ${this.bundleDir} was refused: ${result.message}`,
        );
      }
      this.unrecorded = result;
      this.unrecordedFailed = false;
      if (result.ok) {
        this.watchRoot(result.list.root);
        // What could not be read, told when it changes.
        const unreadable = result.list.unreadable.join("\n");
        if (unreadable !== this.toldUnreadable) {
          this.toldUnreadable = unreadable;
          if (unreadable !== "") {
            this.output.appendLine(
              `Could not read, the list of unrecorded files may be incomplete: ${result.list.unreadable.join(", ")}`,
            );
          }
        }
        if (result.list.bundleOnly && !this.toldBundleOnly) {
          this.toldBundleOnly = true;
          this.output.appendLine(
            `Only the bundle ${this.bundleDir} is looked in for unrecorded files, as neither it nor its parent holds .git.`,
          );
        }
      }
    } catch (error) {
      if (generation !== this.unrecordedGeneration) return;
      this.unrecorded = undefined;
      this.unrecordedFailed = true;
      const e = error as Error & { stderr?: string };
      this.output.appendLine(
        timedOut
          ? `adaptrace unrecorded on ${this.bundleDir} took longer than ${UNRECORDED_TIMEOUT_MS / 1000} seconds and was stopped.`
          : `adaptrace unrecorded failed on ${this.bundleDir}: ${e.message}`,
      );
      if (e.stderr) this.output.appendLine(e.stderr.trimEnd());
    } finally {
      clearTimeout(limit);
      if (generation === this.unrecordedGeneration) {
        this.unrecordedChildren = [];
        this.unrecordedRunning = false;
        if (this.unrecordedAgain) {
          this.unrecordedAgain = false;
          void this.runUnrecorded();
        }
      }
      this.changed();
    }
  }

  // Other folders whose adaptrace.bundle names the same bundle: their
  // saves count too. The settings and the directory to run in are those
  // of the first folder.
  readonly folders: vscode.WorkspaceFolder[] = [];

  // A saved file of the folders: one the bundle records the hash of may be
  // outside the bundle (resource), so every save of a folder counts.
  owns(uri: vscode.Uri): boolean {
    return (
      uri.scheme === "file" &&
      [this.folder, ...this.folders].some((f) =>
        isInside(f.uri.fsPath, uri.fsPath),
      )
    );
  }

  schedule(): void {
    if (this.disposed) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.check();
    }, DEBOUNCE_MS);
  }

  private stopRunning(): void {
    for (const child of this.children) stop(child);
    this.children = [];
  }

  // The last check started.
  private running: Promise<void> = Promise.resolve();

  check(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const run = this.runCheck();
    this.running = run;
    return run;
  }

  // Waits until no check runs or is scheduled: what is shown is then of
  // the files as they are. A check that a later one stopped shows nothing.
  async settled(): Promise<void> {
    for (;;) {
      const run = this.running;
      await run;
      if (this.timer !== undefined) {
        await this.check();
        continue;
      }
      if (run === this.running) return;
    }
  }

  private async runCheck(): Promise<void> {
    // A check scheduled before is covered by this one.
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.stopRunning();
    const generation = ++this.generation;
    const config = vscode.workspace.getConfiguration("adaptrace", this.folder);
    const command = config.get<string>("command") || "adaptrace";
    const strict = config.get<boolean>("strict", true);
    const track = (child: ChildProcess) => this.children.push(child);
    try {
      // Thrown here, a failure is shown as the others are.
      const cwd = this.runDir();
      // Asked until the CLI has it: an update of Adaptrace, or an info
      // that failed once, is taken up at the next check. The reason is
      // told once while it stays the same.
      // unrecorded is asked once a checker: a change of the settings, or a
      // reload after an update, makes the checkers again.
      const askQuickFix = this.quickFix !== true;
      const askUnrecorded = this.unrecordedOn === undefined;
      if (askQuickFix || askUnrecorded) {
        const info = await runCli(
          command,
          ["info", "--format", "json"],
          cwd,
          track,
        ).then(
          (r) => ({ ok: true as const, stdout: r.stdout }),
          (e: Error) => ({
            ok: false as const,
            reason: `adaptrace info failed: ${e.message}`,
          }),
        );
        if (generation !== this.generation) return;
        // Taken from every info that ran, so that an update of the CLI
        // in place is taken up with the Quick Fix.
        if (askUnrecorded || info.ok) {
          this.takeUnrecordedSupport(
            info.ok
              ? featuresOf(info.stdout)?.includes("unrecorded")
                ? { ok: true }
                : {
                    ok: false,
                    reason:
                      "the adaptrace command lacks unrecorded: update Adaptrace to see the unrecorded files",
                  }
              : info,
          );
          // An info that failed is asked again at the next check.
          if (!info.ok) this.unrecordedOn = undefined;
        }
        if (askQuickFix) {
          const support = info.ok ? quickFixSupport(info.stdout) : info;
          this.quickFix = support.ok;
          if (support.ok) {
            if (this.quickFixReason !== undefined) {
              this.output.appendLine(
                `The Quick Fix to record a change is on for ${this.bundleDir}.`,
              );
            }
            this.quickFixReason = undefined;
          } else if (support.reason !== this.quickFixReason) {
            this.quickFixReason = support.reason;
            this.output.appendLine(
              `The Quick Fix to record a change is off for ${this.bundleDir}: ${support.reason}`,
            );
          }
        }
      }
      // Asked at each check, whatever validate and stale come to: a change
      // in the bundle, left to this check by the root's watcher, may
      // change the list (a resource written or removed).
      this.scheduleUnrecorded();
      const [validate, stale] = await Promise.all([
        runCli(
          command,
          [
            "validate",
            this.bundleDir,
            ...(strict ? ["--strict"] : []),
            "--format",
            "json",
          ],
          cwd,
          track,
        ),
        runCli(command, this.staleArgs(), cwd, track),
      ]);
      // A later check started meanwhile: its result is the one to show.
      if (generation !== this.generation) return;
      for (const stderr of [validate.stderr, stale.stderr]) {
        if (stderr.trim() !== "") this.output.appendLine(stderr.trimEnd());
      }
      this.show(parseIssues(validate.stdout), parseStale(stale.stdout));
      this.failed = false;
    } catch (error) {
      if (generation !== this.generation) return;
      this.failed = true;
      this.summary = undefined;
      this.clear();
      const e = error as NodeJS.ErrnoException & { stderr?: string };
      this.output.appendLine(
        e.code === NOT_FOUND
          ? `adaptrace command not found: ${command}. Install it, or set adaptrace.command in your user settings.`
          : `adaptrace failed on ${this.bundleDir}: ${e.message}`,
      );
      if (e.stderr) this.output.appendLine(e.stderr.trimEnd());
    } finally {
      // A run still going when the other failed is stopped too.
      if (generation === this.generation) this.stopRunning();
      this.changed();
    }
  }

  // Whether unrecorded runs, told once in the output while the reason
  // stays the same.
  private takeUnrecordedSupport(
    support: { ok: true } | { ok: false; reason: string },
  ): void {
    this.unrecordedOn = support.ok;
    if (support.ok) {
      this.unrecordedReason = undefined;
      return;
    }
    // A run of a CLI that had it shows nothing now, nor its failure.
    this.stopUnrecorded();
    this.unrecorded = undefined;
    this.unrecordedFailed = false;
    if (support.reason !== this.unrecordedReason) {
      this.unrecordedReason = support.reason;
      this.output.appendLine(
        `The list of unrecorded files is off for ${this.bundleDir}: ${support.reason}`,
      );
    }
  }

  private show(issues: Issue[], stale: StaleDocument[]): void {
    const byFile = new Map<string, vscode.Diagnostic[]>();
    const advices = new Map<string, Advice[]>();
    const recordables = new Map<string, Recordable>();
    const add = (file: string, diagnostic: vscode.Diagnostic) => {
      const path = resolve(this.bundleDir, bundleRelative(file));
      const list = byFile.get(path) ?? [];
      list.push(diagnostic);
      byFile.set(path, list);
    };
    for (const issue of issues) {
      const line = (issue.line ?? 1) - 1;
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER),
        problemText(issue),
        issue.severity === "error"
          ? vscode.DiagnosticSeverity.Error
          : markOf(issue) !== undefined
            ? vscode.DiagnosticSeverity.Information
            : vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = "adaptrace";
      diagnostic.code = issue.code;
      add(issue.file, diagnostic);
      const advice = adviceOf(issue);
      if (advice !== undefined) {
        const key = pathKey(
          resolve(this.bundleDir, bundleRelative(issue.file)),
        );
        const list = advices.get(key) ?? [];
        list.push({ range: diagnostic.range, code: issue.code, advice });
        advices.set(key, list);
      }
      // Every issue a record answers counts, one with no records too:
      // a command one of them refuses is not offered (mergeRecordable).
      if (issue.code === ADDED || issue.code === TO_RECORD) {
        const relative = bundleRelative(issue.file);
        const key = pathKey(resolve(this.bundleDir, relative));
        recordables.set(
          key,
          mergeRecordable(recordables.get(key), {
            relative,
            kind: issue.code === ADDED ? "added" : "to-record",
            records: issue.records ?? [],
          }),
        );
      }
    }
    for (const doc of stale) {
      if (doc.done) continue;
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, Number.MAX_SAFE_INTEGER),
        `stale: ${doc.reasons.join("; ")}`,
        vscode.DiagnosticSeverity.Information,
      );
      diagnostic.source = "adaptrace";
      diagnostic.code = "stale";
      add(doc.path, diagnostic);
    }
    this.clear();
    this.advices = advices;
    for (const [key, r] of recordables) {
      if (r.records.length === 0) recordables.delete(key);
    }
    this.recordables = recordables;
    for (const [path, list] of byFile) {
      const uri = vscode.Uri.file(path);
      this.diagnostics.set(uri, list);
      this.shown.push(uri);
    }
    const marks = new Map<
      string,
      { path: string; relative: string; kinds: MarkKind[] }
    >();
    for (const [relative, kinds] of marksOf(issues, stale)) {
      const path = resolve(this.bundleDir, relative);
      marks.set(pathKey(path), { path, relative, kinds });
    }
    this.setMarks(marks);
    this.summary = summarize(issues, stale);
  }

  private clear(): void {
    for (const uri of this.shown) this.diagnostics.delete(uri);
    this.shown = [];
    this.advices = new Map();
    this.recordables = new Map();
    this.setMarks(new Map());
  }

  private setMarks(
    marks: Map<string, { path: string; relative: string; kinds: MarkKind[] }>,
  ): void {
    const before = [...this.marks.values()].map((m) => m.path);
    this.marks = marks;
    this.marked([...before, ...[...marks.values()].map((m) => m.path)]);
  }

  // Runs the CLI for the Quick Fix, as a check runs it: not stopped by a
  // check that starts meanwhile, as a write must not be cut off.
  run(args: string[]): Promise<Run> {
    const config = vscode.workspace.getConfiguration("adaptrace", this.folder);
    const command = config.get<string>("command") || "adaptrace";
    return runCli(command, args, this.runDir(), () => {});
  }

  // stale --format json for this bundle, as a check runs it.
  staleArgs(): string[] {
    return [
      "stale",
      this.bundleDir,
      ...backlogArgs(this.folder.uri.fsPath),
      "--format",
      "json",
    ];
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.generation++;
    this.stopRunning();
    this.clear();
    this.watcher.dispose();
    this.stopUnrecorded();
    this.folderWatcher?.dispose();
  }
}

// The bundle directory a folder names: adaptrace.bundle, relative to the
// folder, or .adaptrace at its root.
function bundlePath(folder: vscode.WorkspaceFolder): string {
  const setting = vscode.workspace
    .getConfiguration("adaptrace", folder)
    .get<string>("bundle", "")
    .trim();
  return resolve(folder.uri.fsPath, setting === "" ? ".adaptrace" : setting);
}

// The bundle of a folder, or none when it is not a directory.
function bundleOf(folder: vscode.WorkspaceFolder): string | undefined {
  const dir = bundlePath(folder);
  try {
    return existsSync(dir) && statSync(dir).isDirectory() ? dir : undefined;
  } catch {
    return undefined;
  }
}

// The previews of the Quick Fix, read-only documents of their own scheme.
const PREVIEW_SCHEME = "adaptrace-preview";

class Previews implements vscode.TextDocumentContentProvider {
  private readonly texts = new Map<string, string>();
  private count = 0;

  // A new document for each preview: one shown before is not reused.
  add(relative: string, text: string): vscode.Uri {
    const uri = vscode.Uri.from({
      scheme: PREVIEW_SCHEME,
      path: `/${relative}.diff`,
      query: String(++this.count),
    });
    this.texts.set(uri.toString(), text);
    return uri;
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.texts.get(uri.toString()) ?? "";
  }
}

type ModeItem = vscode.QuickPickItem & { mode: RecordChoice["mode"] };

// What to record, as the skill adaptrace-review tells it apart (research
// R4): a review whose meaning is the same, one that changed it, or a
// change that is no review. Only the last when review would refuse the
// document: its frontmatter changed without a record (ADR-078).
function modeItems(records: readonly RecordCommand[]): ModeItem[] {
  const stamp: ModeItem = {
    mode: "stamp",
    label: "Not a review",
    description: "stamp: generated",
    detail:
      "You changed the content without reviewing the whole document. Its dependents are to be reviewed; its review requests stay.",
  };
  if (!records.includes("review")) {
    return [
      {
        ...stamp,
        detail: `${stamp.detail} A review is recorded once this change is: its frontmatter changed without a record, which review refuses.`,
      },
    ];
  }
  return [
    {
      mode: "review",
      label: "Review: the meaning is the same",
      description: "review: verified",
      detail:
        "You reviewed the document, and the change keeps its meaning (a wording fix). Its dependents stay as they are.",
    },
    {
      mode: "review-meaning-changed",
      label: "Review: the meaning changed",
      description: "review --meaning-changed: generated",
      detail:
        "You reviewed the document, and the change alters its meaning. Its dependents are to be reviewed. With no review request settled, it is recorded as a change of the content (stamp).",
    },
    stamp,
  ];
}

type RequestItem = vscode.QuickPickItem & { request: ReviewRequest };

// The review requests to settle (research R5): all, some by their
// because, or none. Undefined when the person cancelled.
async function chooseSettle(
  requests: readonly ReviewRequest[],
): Promise<RecordChoice["settle"] | undefined> {
  if (requests.length === 0) return "all";
  const items: RequestItem[] = requests.map((request) => ({
    request,
    label: request.because ?? "(no document named)",
    description: `requested by ${request.by} at ${request.at}`,
    ...(request.because === null
      ? { detail: "Settled only when every request is chosen." }
      : {}),
    picked: true,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: "Review requests to settle",
    placeHolder:
      "Choose the requests whose document the content still holds under. The others stay.",
    ignoreFocusOut: true,
  });
  if (picked === undefined) return undefined;
  if (picked.length === requests.length) return "all";
  if (picked.length === 0) return "none";
  if (picked.some((p) => p.request.because === null)) {
    void vscode.window.showWarningMessage(
      "A review request that names no document is settled only with all of them: choose them all, or leave it out.",
    );
    return undefined;
  }
  return picked.flatMap((p) =>
    p.request.because === null ? [] : [p.request.because],
  );
}

// A review of a document older than its dependencies counts as a review of
// their changes too (ADR-072): asked, as the skill adaptrace-review gives
// --ack for each.
async function confirmAcks(acks: readonly string[]): Promise<boolean> {
  const answer = await vscode.window.showWarningMessage(
    "These dependencies changed after the document. Did you review it against their changes too?",
    {
      modal: true,
      detail: `${acks.join("\n")}\n\nThe review is recorded as covering them. If not, review the document against them first, or record a change that is no review.`,
    },
    "Yes, Record",
  );
  return answer === "Yes, Record";
}

// The message of a run of the CLI that failed: what it printed on stderr,
// such as a usage error, or the error itself.
function failureText(error: unknown): string {
  const e = error as Error & { stderr?: string };
  const stderr = e.stderr?.trim();
  return stderr ? stderr : e.message;
}

export function activate(context: vscode.ExtensionContext): void {
  const runDir = () => runDirectory(context.globalStorageUri.fsPath);
  const diagnostics = vscode.languages.createDiagnosticCollection("adaptrace");
  const output = vscode.window.createOutputChannel("Adaptrace");
  const status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
  );
  // The unrecorded files, apart from the item above: that one opens the
  // Problems panel, which does not show them (FR-013, FR-013b).
  const unrecordedStatus = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
  );
  unrecordedStatus.command = "adaptrace.showUnrecorded";
  let checkers: BundleChecker[] = [];
  const marks = new Marks((key) => {
    for (const c of checkers) {
      const found = c.marks.get(key);
      if (found !== undefined) return found.kinds;
    }
    return undefined;
  });
  // Watches where each folder's bundle is, so that a bundle created later
  // (adaptrace init, a checkout) is checked, and a removed one is dropped.
  let placeWatchers: vscode.FileSystemWatcher[] = [];
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined;

  const updateUnrecorded = () => {
    const results = checkers.flatMap((c) =>
      c.unrecorded === undefined ? [] : [c.unrecorded],
    );
    const refused = results.flatMap((r) => (r.ok ? [] : [r.message]));
    if (refused.length > 0) {
      unrecordedStatus.text = "$(warning) unrecorded: refused";
      unrecordedStatus.tooltip = `${refused.join("\n")}\n\nClick to see the output.`;
      unrecordedStatus.show();
      return;
    }
    const count = results.reduce(
      (n, r) => n + (r.ok ? r.list.files.length : 0),
      0,
    );
    const unreadable = results.reduce(
      (n, r) => n + (r.ok ? r.list.unreadable.length : 0),
      0,
    );
    // 0 files with paths not read is no sign that all are recorded.
    if (count === 0 && unreadable > 0) {
      unrecordedStatus.text = "$(warning) unrecorded: incomplete";
      unrecordedStatus.tooltip = `Could not read ${unreadable} path(s): the list may be incomplete. They are in the output.`;
      unrecordedStatus.show();
      return;
    }
    if (count === 0) {
      unrecordedStatus.hide();
      return;
    }
    const bundleOnly = results.some((r) => r.ok && r.list.bundleOnly);
    unrecordedStatus.text = `$(file) ${count} unrecorded`;
    unrecordedStatus.tooltip = [
      `Files no document records: ${count}`,
      ...(unreadable > 0
        ? [`Could not read ${unreadable}: the list may be incomplete.`]
        : []),
      ...(bundleOnly
        ? [
            "Only the bundle was looked in, as neither it nor its parent holds .git.",
          ]
        : []),
      "",
      "Click to list them.",
    ].join("\n");
    unrecordedStatus.show();
  };

  const updateStatus = () => {
    updateUnrecorded();
    if (checkers.length === 0) {
      status.hide();
      return;
    }
    if (checkers.some((c) => c.failed || c.unrecordedFailed)) {
      status.text = "$(alert) Adaptrace: check failed";
      status.tooltip = "The adaptrace command failed. Click to see the output.";
      status.command = "adaptrace.showOutput";
      status.show();
      return;
    }
    const done = checkers.flatMap((c) => (c.summary ? [c.summary] : []));
    if (done.length === 0) {
      status.text = "$(sync~spin) Adaptrace";
      status.tooltip = "Checking the bundle";
    } else {
      const total = done.reduce((a, s) => ({
        added: a.added + s.added,
        toRecord: a.toRecord + s.toRecord,
        stale: a.stale + s.stale,
        problems: a.problems + s.problems,
        errors: a.errors + s.errors,
      }));
      status.text = statusText(total);
      status.tooltip = [
        ...markedLines("New, not recorded yet", "added", total.added),
        ...markedLines("Changed after its record", "to-record", total.toRecord),
        ...markedLines("To review (stale)", "stale", total.stale),
        `Other problems: ${total.problems}`,
        "",
        "Click to show the Problems panel.",
      ].join("\n");
    }
    status.command = "workbench.actions.view.problems";
    status.show();
  };

  // A line with the count, then the documents with that mark, a few.
  const markedLines = (
    title: string,
    kind: MarkKind,
    count: number,
  ): string[] => {
    const docs = checkers.flatMap((c) =>
      [...c.marks.values()]
        .filter((m) => m.kinds.includes(kind))
        .map((m) => m.relative),
    );
    const shown = docs.sort().slice(0, 10);
    return [
      `${title} (${BADGES[kind]}): ${count}`,
      ...shown.map((d) => `  ${d}`),
      ...(docs.length > shown.length
        ? [`  and ${docs.length - shown.length} more`]
        : []),
    ];
  };

  const rebuild = () => {
    for (const c of checkers) c.dispose();
    for (const w of placeWatchers) w.dispose();
    checkers = [];
    placeWatchers = [];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const place = bundlePath(folder);
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(
          vscode.Uri.file(dirname(place)),
          basename(place),
        ),
        false,
        true,
        false,
      );
      watcher.onDidCreate(rebuildLater);
      watcher.onDidDelete(rebuildLater);
      placeWatchers.push(watcher);
      const dir = bundleOf(folder);
      if (dir === undefined) continue;
      // One checker a bundle: two would clear each other's diagnostics.
      const same = checkers.find((c) => samePath(c.bundleDir, dir));
      if (same !== undefined) {
        same.folders.push(folder);
        continue;
      }
      checkers.push(
        new BundleChecker(
          folder,
          dir,
          diagnostics,
          output,
          updateStatus,
          (paths) => marks.changed(paths),
          runDir,
        ),
      );
    }
    updateStatus();
    for (const c of checkers) void c.check();
  };

  type UnrecordedItem = vscode.QuickPickItem & {
    checker: BundleChecker;
    path: string;
  };

  // The unrecorded files in a Quick Pick; the one chosen is shown in the
  // Explorer, not opened (FR-013a).
  const showUnrecorded = async (): Promise<void> => {
    const refused = checkers.some((c) => c.unrecorded?.ok === false);
    // Nothing to list but paths not read: what was not read is in the
    // output.
    const empty = checkers.every(
      (c) =>
        c.unrecorded === undefined ||
        !c.unrecorded.ok ||
        c.unrecorded.list.files.length === 0,
    );
    if (refused || empty) {
      output.show();
      return;
    }
    const many = checkers.length > 1;
    const items: UnrecordedItem[] = checkers.flatMap((checker) => {
      const result = checker.unrecorded;
      if (result === undefined || !result.ok) return [];
      return result.list.files.map((file) => ({
        checker,
        path: resolve(result.list.root, file),
        label: file,
        ...(many ? { description: checker.folder.name } : {}),
      }));
    });
    if (items.length === 0) return;
    const picked = await vscode.window.showQuickPick(items, {
      title: "Files no document records",
      placeHolder: "Choose a file to show it in the Explorer",
      matchOnDescription: true,
    });
    if (picked === undefined) return;
    if (!existsSync(picked.path)) {
      output.appendLine(
        `${picked.path} is no longer there: listing the unrecorded files again.`,
      );
      picked.checker.scheduleUnrecorded();
      return;
    }
    // The root may be above the workspace folders (a parent that holds
    // .git): the Explorer cannot show a file there. Its path goes to the
    // output, and the OS file manager shows it where it can (not on a
    // remote host other than WSL). Nothing opens it (FR-013a).
    const uri = vscode.Uri.file(picked.path);
    if (vscode.workspace.getWorkspaceFolder(uri) !== undefined) {
      await vscode.commands.executeCommand("revealInExplorer", uri);
      return;
    }
    output.appendLine(
      `Unrecorded, outside the workspace folders: ${picked.path}`,
    );
    const remote = vscode.env.remoteName;
    if (remote === undefined || remote === "wsl") {
      await vscode.commands.executeCommand("revealFileInOS", uri);
    } else {
      output.show(true);
    }
  };

  const previews = new Previews();
  let recording = false;

  // The record Quick Fix (ADR-130, data-model.md): each step may stop, and
  // nothing is written until the person approves the CLI's preview.
  const record = async (uri: vscode.Uri | undefined): Promise<void> => {
    if (uri === undefined) return;
    if (recording) {
      void vscode.window.showInformationMessage(
        "Adaptrace: another record is in progress.",
      );
      return;
    }
    recording = true;
    try {
      await recordDocument(uri);
    } finally {
      recording = false;
    }
  };

  const recordDocument = async (uri: vscode.Uri): Promise<void> => {
    const key = pathKey(uri.fsPath);
    // Only with a CLI that has what the Quick Fix needs (research R3).
    const find = () =>
      checkers.find((c) => c.quickFix === true && c.recordables.has(key));
    let checker = find();
    if (checker === undefined) return;
    // Who records: the user settings only (FR-006), never guessed.
    const actor = vscode.workspace
      .getConfiguration("adaptrace", checker.folder)
      .get<string>("actor", "")
      .trim();
    if (actor === "") {
      const open = await vscode.window.showWarningMessage(
        "Set adaptrace.actor in your user settings to who records the change (for example human:sato).",
        "Open Settings",
      );
      if (open !== undefined) {
        await vscode.commands.executeCommand(
          "workbench.action.openSettings",
          "adaptrace.actor",
        );
      }
      return;
    }
    // The CLI records the file as saved (FR-008).
    const open = vscode.workspace.textDocuments.find(
      (d) => pathKey(d.uri.fsPath) === key,
    );
    if (open?.isDirty) {
      const save = await vscode.window.showWarningMessage(
        "The document has changes not saved. The record is of the file as it is saved.",
        { modal: true },
        "Save and Continue",
      );
      if (save === undefined || !(await open.save())) return;
      // What the save changed is checked again before the choice: by the
      // last check, as the save schedules one more.
      await checker.check();
      await checker.settled();
      checker = find();
      if (checker === undefined) return;
    }
    const target = checker.recordables.get(key);
    if (target === undefined) return;
    try {
      // N: nothing to choose (FR-003). E: what the person did.
      const mode =
        choiceFor(target) ??
        (await vscode.window.showQuickPick(modeItems(target.records), {
          title: `Record the change of ${target.relative}`,
          placeHolder: "What did you do to the document?",
          ignoreFocusOut: true,
        }));
      if (mode === undefined) return;
      const stale =
        mode.mode === "stamp"
          ? null
          : (await checker.run(checker.staleArgs())).stdout;
      const requests = stale === null ? [] : requestsOf(stale, target.relative);
      const settle =
        mode.mode === "stamp" ? "all" : await chooseSettle(requests);
      if (settle === undefined) return;
      const choice: RecordChoice = { mode: mode.mode, settle };
      const plan = (acks: string[] = []) =>
        recordArgs(
          target.relative,
          checker.bundleDir,
          actor,
          choice,
          requests,
          acks,
        );
      const acks = acksOf(
        plan(),
        requests,
        stale === null ? [] : changedDependenciesOf(stale, target.relative),
      );
      if (acks.length > 0 && !(await confirmAcks(acks))) return;
      const planned = plan(acks);
      const preview = parsePreview(
        planned,
        (await checker.run(planned.args)).stdout,
      );
      if (!(await approve(target.relative, preview))) return;
      // A document it writes with changes not saved (typed into while the
      // choices were open, or a dependent stamp writes the version into):
      // the write would go under a buffer the next save could put back
      // over the record.
      const writes = new Set([
        key,
        ...preview.others.map((p) => pathKey(resolve(checker.bundleDir, p))),
      ]);
      const dirty = vscode.workspace.textDocuments.filter(
        (d) => d.isDirty && writes.has(pathKey(d.uri.fsPath)),
      );
      if (dirty.length > 0) {
        void vscode.window.showWarningMessage(
          `Adaptrace: nothing was recorded. These documents it writes have changes not saved: ${dirty.map((d) => vscode.workspace.asRelativePath(d.uri)).join(", ")}. Save them, then record again.`,
        );
        return;
      }
      const written = await checker.run(
        writeArgs(preview.args, preview.readSha256),
      );
      parseWritten(planned, written.stdout);
      // The watcher sees the write too; asked here so that it is not missed.
      checker.schedule();
      void vscode.window.showInformationMessage(
        `Adaptrace: recorded ${preview.record} on ${target.relative}.`,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Adaptrace: nothing was recorded. ${failureText(error)}`,
      );
    }
  };

  // Shows the preview's diff, and asks to record it.
  const approve = async (
    relative: string,
    preview: RecordPreview,
  ): Promise<boolean> => {
    const doc = await vscode.workspace.openTextDocument(
      previews.add(relative, preview.diff),
    );
    await vscode.window.showTextDocument(doc, {
      preview: true,
      viewColumn: vscode.ViewColumn.Beside,
    });
    const settled =
      preview.settled.length === 0
        ? ""
        : ` It settles ${preview.settled.length} review request(s): ${preview.settled.map((s) => s ?? "(no document named)").join(", ")}.`;
    const others =
      preview.others.length === 0
        ? ""
        : ` It also writes the version of ${relative} into ${preview.others.length} document(s) that depend on it: ${preview.others.join(", ")}.`;
    const answer = await vscode.window.showInformationMessage(
      `Record ${preview.record} on ${relative}?`,
      {
        modal: true,
        detail: `adaptrace ${preview.args.slice(0, 2).join(" ")} writes what the preview beside shows.${settled}${others}`,
      },
      "Record",
    );
    return answer === "Record";
  };

  function rebuildLater(): void {
    if (rebuildTimer !== undefined) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      rebuildTimer = undefined;
      rebuild();
    }, DEBOUNCE_MS);
  }

  context.subscriptions.push(
    diagnostics,
    output,
    status,
    unrecordedStatus,
    marks,
    vscode.window.registerFileDecorationProvider(marks),
    vscode.workspace.registerTextDocumentContentProvider(
      PREVIEW_SCHEME,
      previews,
    ),
    // Offered on a document changed after its record (E), when the CLI
    // tells what records it (T018).
    vscode.languages.registerCodeActionsProvider(
      { scheme: "file" },
      {
        provideCodeActions: (document, _range, context) => {
          const key = pathKey(document.uri.fsPath);
          const checker = checkers.find(
            (c) => c.quickFix === true && c.recordables.has(key),
          );
          const kind = checker?.recordables.get(key)?.kind;
          if (kind === undefined || kind === "stale") return [];
          // On the issue that gives the mark (N or E), as the Problems panel
          // shows it.
          const code = kind === "added" ? ADDED : TO_RECORD;
          const diagnostics = context.diagnostics.filter(
            (d) => d.source === "adaptrace" && d.code === code,
          );
          if (diagnostics.length === 0) return [];
          const title =
            kind === "added" ? "Record the document" : "Record the change";
          const action = new vscode.CodeAction(
            title,
            vscode.CodeActionKind.QuickFix,
          );
          action.diagnostics = diagnostics;
          action.command = {
            command: "adaptrace.record",
            title,
            arguments: [document.uri],
          };
          return [action];
        },
      },
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
    vscode.languages.registerHoverProvider(
      { scheme: "file" },
      {
        provideHover: (document, position) =>
          adviceHover(
            checkers.flatMap(
              (c) => c.advices.get(pathKey(document.uri.fsPath)) ?? [],
            ),
            position,
          ),
      },
    ),
    {
      dispose: () => {
        if (rebuildTimer !== undefined) clearTimeout(rebuildTimer);
        for (const c of checkers) c.dispose();
        for (const w of placeWatchers) w.dispose();
      },
    },
    vscode.workspace.onDidSaveTextDocument((doc) => {
      for (const c of checkers) if (c.owns(doc.uri)) c.schedule();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(rebuild),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("adaptrace")) rebuild();
    }),
    vscode.commands.registerCommand("adaptrace.check", () => {
      if (checkers.length === 0) {
        void vscode.window.showInformationMessage(
          `No Adaptrace bundle found. Set adaptrace.bundle, or create one with adaptrace init.`,
        );
        return;
      }
      for (const c of checkers) void c.check();
    }),
    vscode.commands.registerCommand("adaptrace.showOutput", () =>
      output.show(),
    ),
    vscode.commands.registerCommand("adaptrace.record", record),
    vscode.commands.registerCommand("adaptrace.showUnrecorded", showUnrecorded),
  );
  rebuild();
}

export function deactivate(): void {}
