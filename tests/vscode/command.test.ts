import { describe, expect, test } from "bun:test";
import { cliEnv, resolveCommand } from "../../editors/vscode/src/command";

const files = new Set([
  "/usr/local/bin/adaptrace",
  "/repo/adaptrace",
  "C:\\tools\\bin\\adaptrace.exe",
  "C:\\Program Files\\adaptrace\\adaptrace.exe",
  "C:\\npm\\adaptrace.cmd",
]);
const exists = (p: string) => files.has(p);

describe("resolveCommand", () => {
  test("finds a name on POSIX on the absolute entries of PATH alone", () => {
    const env = { PATH: ".::/repo-relative:/usr/local/bin" };
    expect(resolveCommand("adaptrace", "linux", env, exists)).toBe(
      "/usr/local/bin/adaptrace",
    );
    // The workspace (/repo) is reached only through "." or "": not used.
    expect(() =>
      resolveCommand("adaptrace", "linux", { PATH: ".:" }, exists),
    ).toThrow("not found on PATH");
  });

  test("refuses a relative path, found from the workspace", () => {
    expect(() => resolveCommand("./adaptrace", "linux", {}, exists)).toThrow(
      "must be a command name or an absolute path",
    );
    expect(() =>
      resolveCommand("bin\\adaptrace.exe", "win32", {}, exists),
    ).toThrow("must be a command name or an absolute path");
  });

  test("finds the .exe on Windows, quoted PATH entries included", () => {
    const env = { Path: '.;"C:\\tools\\bin";C:\\npm' };
    expect(resolveCommand("adaptrace", "win32", env, exists)).toBe(
      "C:\\tools\\bin\\adaptrace.exe",
    );
  });

  test("adds .exe to an absolute path on Windows", () => {
    expect(
      resolveCommand(
        "C:\\Program Files\\adaptrace\\adaptrace",
        "win32",
        {},
        exists,
      ),
    ).toBe("C:\\Program Files\\adaptrace\\adaptrace.exe");
  });

  test("does not run a .cmd or .bat on Windows", () => {
    expect(() =>
      resolveCommand("C:\\npm\\adaptrace.cmd", "win32", {}, exists),
    ).toThrow("would run through cmd.exe");
    expect(() =>
      resolveCommand("adaptrace", "win32", { Path: "C:\\npm" }, exists),
    ).toThrow("set adaptrace.command to the adaptrace .exe");
  });

  test("takes on Windows only a path with a drive letter or UNC", () => {
    expect(() =>
      resolveCommand("\\tools\\adaptrace.exe", "win32", {}, exists),
    ).toThrow("must be a command name or an absolute path");
    expect(() =>
      resolveCommand("adaptrace", "win32", { Path: "\\tools\\bin" }, exists),
    ).toThrow("not found on PATH");
  });
});

describe("cliEnv", () => {
  test("keeps the absolute entries of PATH alone on POSIX", () => {
    expect(cliEnv({ PATH: ".::/usr/bin:bin", HOME: "/h" }, "linux")).toEqual({
      PATH: "/usr/bin",
      HOME: "/h",
    });
  });

  test("never gives POSIX an empty PATH, read as the current directory", () => {
    expect(cliEnv({ PATH: ".:bin" }, "linux").PATH).toBe("/usr/bin:/bin");
    expect(cliEnv({}, "linux").PATH).toBe("/usr/bin:/bin");
  });

  test("on Windows, one PATH and no lookup in the current directory", () => {
    expect(
      cliEnv({ Path: '.;"C:\\tools";D:\\x', PATH: "dup" }, "win32"),
    ).toEqual({
      Path: "C:\\tools;D:\\x",
      NoDefaultCurrentDirectoryInExePath: "1",
    });
  });
});
