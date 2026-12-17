// How the extension starts the adaptrace command. No vscode import here,
// so that bun test runs it (ADR-125).
import { accessSync, constants, statSync } from "node:fs";
import { posix, win32 } from "node:path";

// Whether a path is a file this user may run.
function isProgram(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    if (process.platform !== "win32") accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// On Windows only programs started without a shell: cmd.exe, which a .cmd
// or .bat needs, looks in the current directory (the workspace) first and
// expands %NAME% inside quotes. bun add -g and the release builds both
// install an .exe.
const WINDOWS_EXTS = [".exe", ".com"];

// An absolute path. On Windows with a drive letter or as a UNC path: a
// path such as \tools is taken on the current drive, which differs
// between the extension and the CLI it starts in the workspace.
function absolute(path: string, windows: boolean): boolean {
  return windows
    ? /^([a-zA-Z]:[\\/]|\\\\[^\\])/.test(path)
    : posix.isAbsolute(path);
}

// The code of the error when the command is not found: apart from a spawn
// failing with ENOENT, which may have other causes.
export const NOT_FOUND = "ADAPTRACE_COMMAND_NOT_FOUND";

// The absolute path of adaptrace.command: a name, found on PATH, or an
// absolute path. A relative path, and relative entries of PATH (".", ""),
// are not used, as they would be read from the current directory. An
// absolute entry is the user's own choice, one into the workspace (direnv,
// a venv) included.
export function resolveCommand(
  command: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = isProgram,
): string {
  const windows = platform === "win32";
  const path = windows ? win32 : posix;
  const bare = !/[\\/]/.test(command) && !(windows && command.includes(":"));
  if (!bare && !absolute(command, windows)) {
    throw new Error(
      `adaptrace.command must be a command name or an absolute path, not ${command}`,
    );
  }
  const shellOnly = (name: string) =>
    windows && /\.(cmd|bat)$/i.test(name)
      ? new Error(
          `${name}: a .cmd or .bat would run through cmd.exe; set adaptrace.command to the adaptrace .exe`,
        )
      : undefined;
  const refused = shellOnly(command);
  if (refused) throw refused;
  // A name as given, or with each extension Windows runs.
  const names = (base: string): string[] => {
    if (!windows) return [base];
    const ext = win32.extname(base).toLowerCase();
    return WINDOWS_EXTS.includes(ext)
      ? [base]
      : WINDOWS_EXTS.map((e) => base + e);
  };
  const dirs = bare ? safePath(env, windows) : [""];
  for (const dir of dirs) {
    for (const name of names(bare ? path.join(dir, command) : command)) {
      if (exists(name)) return name;
    }
  }
  // Installed as a .cmd only (npm): say so, not that it is missing.
  if (windows && bare) {
    for (const dir of dirs) {
      for (const ext of [".cmd", ".bat"]) {
        const shim = path.join(dir, command + ext);
        if (exists(shim)) throw shellOnly(shim);
      }
    }
  }
  throw Object.assign(
    new Error(
      bare ? `${command} not found on PATH` : `${command} is not a program`,
    ),
    { code: NOT_FOUND },
  );
}

function pathKey(env: NodeJS.ProcessEnv, windows: boolean): string {
  // Windows keeps the name as written (Path); POSIX names it PATH.
  return windows
    ? (Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "Path")
    : "PATH";
}

// The absolute entries of PATH, unquoted on Windows.
function safePath(env: NodeJS.ProcessEnv, windows: boolean): string[] {
  return (env[pathKey(env, windows)] ?? "")
    .split(windows ? ";" : ":")
    .map((d) => (windows ? d.replace(/^"(.*)"$/, "$1") : d))
    .filter((d) => absolute(d, windows));
}

// The environment of the CLI: PATH with its absolute entries alone, as
// the CLI looks up programs too (#!/usr/bin/env bun, a shim starting bun,
// git), and on Windows no lookup in the current directory. The CLI does
// not run in the workspace either (extension.ts).
export function cliEnv(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const windows = platform === "win32";
  const key = pathKey(env, windows);
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (k.toUpperCase() !== "PATH" || k === key) out[k] = v;
  }
  const dirs = safePath(env, windows);
  // An empty PATH is read as the current directory on POSIX.
  out[key] =
    dirs.length > 0 || windows
      ? dirs.join(windows ? ";" : ":")
      : "/usr/bin:/bin";
  if (windows) out.NoDefaultCurrentDirectoryInExePath = "1";
  return out;
}
