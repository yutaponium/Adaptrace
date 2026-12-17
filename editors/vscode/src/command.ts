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

// The absolute path of adaptrace.command: a name, found on PATH, or an
// absolute path. Never one found from the workspace folder, the directory
// the CLI runs in, so that a repository cannot supply the program: a
// relative path, and relative entries of PATH (".", ""), are not used.
export function resolveCommand(
  command: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = isProgram,
): string {
  const windows = platform === "win32";
  const path = windows ? win32 : posix;
  const bare = !/[\\/]/.test(command) && !(windows && command.includes(":"));
  if (!bare && !path.isAbsolute(command)) {
    throw new Error(
      `adaptrace.command must be a command name or an absolute path, not ${command}`,
    );
  }
  // A name as given, or with each extension Windows runs.
  const names = (base: string): string[] => {
    if (!windows) return [base];
    const ext = win32.extname(base).toLowerCase();
    if (ext === ".cmd" || ext === ".bat") {
      throw new Error(
        `${base}: a .cmd or .bat would run through cmd.exe; set adaptrace.command to the adaptrace .exe`,
      );
    }
    return WINDOWS_EXTS.includes(ext)
      ? [base]
      : WINDOWS_EXTS.map((e) => base + e);
  };
  const dirs = bare
    ? pathEntries(env, windows).filter((d) => path.isAbsolute(d))
    : [""];
  for (const dir of dirs) {
    for (const name of names(bare ? path.join(dir, command) : command)) {
      if (exists(name)) return name;
    }
  }
  throw Object.assign(
    new Error(
      bare ? `${command} not found on PATH` : `${command} is not a program`,
    ),
    { code: "ENOENT" },
  );
}

function pathEntries(env: NodeJS.ProcessEnv, windows: boolean): string[] {
  // Windows keeps the name as written (Path); POSIX names it PATH.
  const value = windows
    ? (Object.entries(env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "")
    : (env.PATH ?? "");
  return value
    .split(windows ? ";" : ":")
    .map((d) => (windows ? d.replace(/^"(.*)"$/, "$1") : d))
    .filter((d) => d !== "");
}
