import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { unifiedDiff } from "../../diff";
import { findConcept } from "../../impact";
import { resolvePath } from "../../links";
import { why } from "../../refusal";
import { planToc, type TocAdd } from "../../toc";
import { changedSince, createNew } from "../../write-check";
import { migratedConfig } from "../config-check";
import {
  type Command,
  type Context,
  changedRefusal,
  DEFAULT_BUNDLE,
  failure,
  isDirectory,
  openBundle,
  pickFormat,
  UsageError,
} from "../shared";

// A path to remove, as a bundle path: from the root, with .md. As
// findConcept reads a document: a bundle path, or a path on disk in the
// bundle when the bundle has no such directory (the document may be gone).
function removedPath(root: string, arg: string): string {
  const onDisk = relative(resolve(root), resolve(arg)).split(sep).join("/");
  const asBundle = resolvePath(`/${arg.replace(/^\/+/, "")}`, "");
  const useDisk =
    onDisk !== "" &&
    !onDisk.startsWith("..") &&
    !isAbsolute(onDisk) &&
    asBundle !== null &&
    onDisk !== asBundle &&
    !existsSync(join(root, posix.dirname(asBundle)));
  const resolved = useDisk ? onDisk : asBundle;
  if (resolved === null || resolved === "") {
    throw new UsageError(`--remove takes a path in the bundle, not '${arg}'`);
  }
  const path = resolved.endsWith(".md") ? resolved : `${resolved}.md`;
  if (
    posix.basename(path) === "index.md" ||
    posix.basename(path) === "log.md"
  ) {
    throw new UsageError(`--remove takes a document, not '${arg}'`);
  }
  return path;
}

// Adds the link to each document to the index.md of its directory, and
// removes the links to --remove (ADR-120). A preview without --write.
export async function runIndex({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const docs = dir === undefined ? [] : [dir, ...rest];
  if (docs.length === 0 && (values.remove ?? []).length === 0) {
    throw new UsageError("index needs a document, or --remove <path>");
  }
  const heading = values.heading?.trim();
  if (heading !== undefined && heading === "") {
    throw new UsageError("--heading takes the heading of the new index.md");
  }
  const root = bundleDir ?? DEFAULT_BUNDLE;
  if (!(await isDirectory(root))) {
    throw new UsageError(`bundle directory '${root}' not found`);
  }
  // As the commands that write documents: not in a bundle not migrated.
  migratedConfig(root);
  const removes = (values.remove ?? []).map((arg) => removedPath(root, arg));
  const bundle = await openBundle(root);
  const adds: TocAdd[] = docs.map((arg) => {
    const path = findConcept(bundle, arg);
    if (path === null) {
      throw new UsageError(`'${arg}' is not a document in ${root}`);
    }
    const title = bundle.concepts.get(path)?.frontmatter.title;
    return {
      path,
      title:
        typeof title === "string" && title.trim() !== ""
          ? title.trim()
          : posix.basename(path, ".md"),
    };
  });
  const texts = new Map<string, string | null>();
  const read = (path: string): string | null => texts.get(path) ?? null;
  // The index.md files the plan may read: those of the documents' and the
  // removed paths' directories, and their parents.
  const wanted = new Set<string>();
  for (const p of [...adds.map((a) => a.path), ...removes]) {
    let d = posix.dirname(p);
    for (let i = 0; i < 2; i++) {
      wanted.add(d === "." ? "index.md" : `${d}/index.md`);
      if (d === ".") break;
      d = posix.dirname(d);
    }
  }
  for (const path of wanted) {
    texts.set(
      path,
      await readFile(join(root, path), "utf8").catch(
        (e: NodeJS.ErrnoException) => {
          if (e.code === "ENOENT") return null;
          throw new UsageError(`cannot read ${path}: ${e.message}`);
        },
      ),
    );
  }
  const plan = planToc(read, adds, removes, heading);
  if ("error" in plan) {
    if (plan.code === "usage") throw new UsageError(plan.error);
    throw failure({ ...why("no-parent-index"), error: plan.error });
  }
  const write = values.write === true && plan.files.length > 0;
  if (write) {
    const baseline = new Map<string, string>();
    for (const f of plan.files) {
      if (f.before !== null) baseline.set(f.path, f.before);
    }
    const changed = await changedSince(
      root,
      plan.files.map((f) => f.path),
      baseline,
    );
    if (changed.length > 0) throw changedRefusal(changed);
    // New files first: when one turns out to be there, nothing is written.
    const order = [
      ...plan.files.filter((f) => f.before === null),
      ...plan.files.filter((f) => f.before !== null),
    ];
    const made: string[] = [];
    for (const f of order) {
      const full = join(root, f.path);
      if (f.before === null) {
        if ((await createNew(full, f.text)) === "exists") {
          // The ones made before it are taken back.
          for (const m of made) await unlink(join(root, m)).catch(() => {});
          throw changedRefusal([f.path]);
        }
        made.push(f.path);
      } else {
        await writeFile(full, f.text);
      }
    }
  }
  const files = plan.files.map((f) => ({
    path: f.path,
    newFile: f.before === null,
    diff: unifiedDiff(f.before ?? "", f.text, f.path),
  }));
  if (format === "json") {
    console.log(
      JSON.stringify(
        {
          files,
          present: plan.present,
          absent: plan.absent,
          written: write,
        },
        null,
        2,
      ),
    );
  } else {
    const state =
      plan.files.length === 0
        ? "nothing to change"
        : write
          ? "written"
          : "preview: add --write to write it";
    const lines = [`index.md  (${state})`];
    for (const p of plan.present) lines.push(`already linked: ${p}`);
    for (const p of plan.absent) lines.push(`not linked: ${p}`);
    for (const f of files) lines.push(f.diff.replace(/\n$/, ""));
    console.log(lines.join("\n"));
  }
  return 0;
}

export const indexCommand: Command = {
  name: "index",
  takesDocument: true,
  extraPositionals: "any",
  options: ["format", "write", "remove", "heading"],
  run: runIndex,
};
