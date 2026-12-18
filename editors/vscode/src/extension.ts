// The Adaptrace extension for VS Code (ADR-125): after a save, run the
// adaptrace CLI on the bundle and show what it finds in the Problems panel,
// the status bar, and as marks on the documents in the Explorer and tabs. It writes nothing: what to record is for a person to
// decide (design principle 6), and every check is the CLI's (ADR-026).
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
  adviceOf,
  BADGES,
  bundleRelative,
  type Issue,
  type MarkKind,
  markOf,
  marksOf,
  markTooltip,
  parseIssues,
  parseStale,
  problemText,
  type StaleDocument,
  type Summary,
  statusText,
  summarize,
} from "./report";

const DEBOUNCE_MS = 400;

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

// --backlog for the folder's backlog/, when it is a directory.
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

  async check(): Promise<void> {
    this.stopRunning();
    const generation = ++this.generation;
    const config = vscode.workspace.getConfiguration("adaptrace", this.folder);
    const command = config.get<string>("command") || "adaptrace";
    const strict = config.get<boolean>("strict", true);
    const track = (child: ChildProcess) => this.children.push(child);
    try {
      // Thrown here, a failure is shown as the others are.
      const cwd = this.runDir();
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
        runCli(
          command,
          [
            "stale",
            this.bundleDir,
            // The CLI takes the Backlog.md directory (done states) from
            // where it runs by default, which is not the folder here. Given
            // only when it is there: a missing one given is warned of.
            ...backlogArgs(this.folder.uri.fsPath),
            "--format",
            "json",
          ],
          cwd,
          track,
        ),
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

  private show(issues: Issue[], stale: StaleDocument[]): void {
    const byFile = new Map<string, vscode.Diagnostic[]>();
    const advices = new Map<string, Advice[]>();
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
    this.setMarks(new Map());
  }

  private setMarks(
    marks: Map<string, { path: string; relative: string; kinds: MarkKind[] }>,
  ): void {
    const before = [...this.marks.values()].map((m) => m.path);
    this.marks = marks;
    this.marked([...before, ...[...marks.values()].map((m) => m.path)]);
  }

  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.generation++;
    this.stopRunning();
    this.clear();
    this.watcher.dispose();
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

export function activate(context: vscode.ExtensionContext): void {
  const runDir = () => runDirectory(context.globalStorageUri.fsPath);
  const diagnostics = vscode.languages.createDiagnosticCollection("adaptrace");
  const output = vscode.window.createOutputChannel("Adaptrace");
  const status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
  );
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

  const updateStatus = () => {
    if (checkers.length === 0) {
      status.hide();
      return;
    }
    if (checkers.some((c) => c.failed)) {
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
    marks,
    vscode.window.registerFileDecorationProvider(marks),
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
  );
  rebuild();
}

export function deactivate(): void {}
