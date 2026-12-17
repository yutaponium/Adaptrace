import { describe, expect, test } from "bun:test";
import { commandLine } from "../../editors/vscode/src/command";

const files = new Set([
  "C:\\tools\\bin\\adaptrace.cmd",
  "C:\\Program Files\\adaptrace\\adaptrace.exe",
]);
const exists = (p: string) => files.has(p);
const env = { Path: "C:\\tools\\bin;.;relative\\dir", PATHEXT: ".EXE;.CMD" };

describe("commandLine", () => {
  test("runs a name on POSIX as it is, without a shell", () => {
    expect(commandLine("adaptrace", ["validate"], "linux", {}, exists)).toEqual(
      { file: "adaptrace", args: ["validate"], shell: false },
    );
  });

  test("refuses a relative path, found from the workspace", () => {
    expect(() => commandLine("./adaptrace", [], "linux", {}, exists)).toThrow(
      "must be a command name or an absolute path",
    );
    expect(() =>
      commandLine("bin\\adaptrace.cmd", [], "win32", env, exists),
    ).toThrow("must be a command name or an absolute path");
  });

  test("finds a name on Windows on PATH alone, and quotes it for cmd.exe", () => {
    expect(
      commandLine(
        "adaptrace",
        ["validate", "C:\\w s\\.adaptrace"],
        "win32",
        env,
        exists,
      ),
    ).toEqual({
      file: '"C:\\tools\\bin\\adaptrace.cmd"',
      args: ['"validate"', '"C:\\w s\\.adaptrace"'],
      shell: true,
    });
  });

  test("runs an absolute .exe on Windows without a shell", () => {
    const file = "C:\\Program Files\\adaptrace\\adaptrace.exe";
    expect(commandLine(file, ["stale"], "win32", env, exists)).toEqual({
      file,
      args: ["stale"],
      shell: false,
    });
  });

  test("says a name not on PATH is not found", () => {
    expect(() => commandLine("nothing", [], "win32", env, exists)).toThrow(
      "not found on PATH",
    );
  });

  test("refuses what cmd.exe would expand", () => {
    expect(() =>
      commandLine(
        "adaptrace",
        ["C:\\%USERNAME%\\.adaptrace"],
        "win32",
        env,
        exists,
      ),
    ).toThrow("cannot pass");
  });
});
