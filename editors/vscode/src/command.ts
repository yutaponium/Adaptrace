// How the extension starts the adaptrace command. No vscode import here,
// so that bun test runs it (ADR-125).
import { existsSync, statSync } from "node:fs";
import { posix, win32 } from "node:path";

export interface CommandLine {
  file: string;
  args: string[];
  // Whether to start it through the shell: a .cmd or .bat on Windows.
  shell: boolean;
}

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

// adaptrace.command is a bare name, found on PATH, or an absolute path. A
// relative path would be found from the workspace folder, the directory
// the CLI runs in, which would let a repository supply the program.
export function commandLine(
  command: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = isFile,
): CommandLine {
  const windows = platform === "win32";
  const path = windows ? win32 : posix;
  const bare = !/[\\/]/.test(command) && !(windows && command.includes(":"));
  if (!bare && !path.isAbsolute(command)) {
    throw new Error(
      `adaptrace.command must be a command name or an absolute path, not ${command}`,
    );
  }
  if (!windows) return { file: command, args, shell: false };
  // On Windows the installed command is a .cmd shim, which only cmd.exe
  // starts. cmd.exe looks in the current directory, the workspace, before
  // PATH: the command is found here on PATH alone and given whole.
  const file = bare ? onPath(command, env, exists) : command;
  if (file === undefined) {
    throw Object.assign(new Error(`${command} not found on PATH`), {
      code: "ENOENT",
    });
  }
  const shell = /\.(cmd|bat)$/i.test(file);
  if (!shell) return { file, args, shell };
  // cmd.exe expands %NAME% even inside quotes, and a quote cannot be
  // escaped there: such a value is refused rather than passed wrongly.
  for (const value of [file, ...args]) {
    if (/[%"\r\n]/.test(value)) {
      throw new Error(`cannot pass ${value} to cmd.exe safely`);
    }
  }
  const quote = (value: string) => `"${value}"`;
  return { file: quote(file), args: args.map(quote), shell };
}

function onPath(
  name: string,
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean,
): string | undefined {
  const get = (key: string) =>
    Object.entries(env).find(([k]) => k.toUpperCase() === key)?.[1] ?? "";
  const dirs = get("PATH")
    .split(";")
    .filter((d) => d !== "" && win32.isAbsolute(d));
  const exts = (get("PATHEXT") || ".COM;.EXE;.BAT;.CMD")
    .split(";")
    .filter((e) => e !== "");
  const hasExt = exts.some((e) => name.toUpperCase().endsWith(e.toUpperCase()));
  for (const dir of dirs) {
    if (hasExt && exists(win32.join(dir, name))) return win32.join(dir, name);
    for (const ext of exts) {
      const candidate = win32.join(dir, name + ext.toLowerCase());
      if (exists(candidate)) return candidate;
    }
  }
  return undefined;
}
