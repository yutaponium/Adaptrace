import { readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { unifiedDiff } from "../../diff";
import { findConcept } from "../../impact";
import { MAX_NESTING, tooDeepLine } from "../../links";
import { why } from "../../refusal";
import { INDEX_FILE, indexOf, linksTo, planToc, type TocAdd } from "../../toc";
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

// Decodes UTF-8 and refuses anything else; a byte order mark is kept, to
// be written back as it was.
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

// The paths an argument of --remove may name, as bundle paths with .md:
// the bundle path, then the path on disk when it is in the bundle. The
// one an index.md links to is taken (the document may be gone).
function removedCandidates(root: string, arg: string): string[] {
  const onDisk = relative(resolve(root), resolve(arg)).split(sep).join("/");
  // A path, not a URL: "#", "?" and "%" are part of the name.
  const normal = posix.normalize(arg.replace(/^\/+/, ""));
  const asBundle =
    normal === ".." || normal.startsWith("../") || normal === "."
      ? null
      : normal;
  const found = [asBundle];
  if (onDisk !== "" && !onDisk.startsWith("..") && !isAbsolute(onDisk)) {
    found.push(onDisk);
  }
  const paths = [
    ...new Set(
      found
        .filter((p): p is string => p !== null && p !== "")
        .map((p) => (p.endsWith(".md") ? p : `${p}.md`)),
    ),
  ];
  if (paths.length === 0) {
    throw new UsageError(`--remove takes a path in the bundle, not '${arg}'`);
  }
  if (
    paths.some(
      (p) => posix.basename(p) === INDEX_FILE || posix.basename(p) === "log.md",
    )
  ) {
    throw new UsageError(`--remove takes a document, not '${arg}'`);
  }
  return paths;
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
  const candidates = (values.remove ?? []).map((arg) =>
    removedCandidates(root, arg),
  );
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
  // The bytes of each index.md the plan may read, decoded when it reads it:
  // one that is not UTF-8 (Shift_JIS, say) would be written back with what
  // does not decode replaced, so reading it is refused.
  const texts = new Map<string, Uint8Array | null>();
  const read = (path: string): string | null => {
    const bytes = texts.get(path) ?? null;
    if (bytes === null) return null;
    let text: string;
    try {
      text = UTF8.decode(bytes);
    } catch {
      throw failure({
        ...why("unsafe-edit", path),
        error: `${path} is not UTF-8; convert it, then run index again`,
      });
    }
    // Its links would not be read (see tooDeepLine).
    if (tooDeepLine(text) >= 0) {
      throw failure({
        ...why("unsafe-edit", path),
        error: `${path} has a line nested more than ${MAX_NESTING} characters deep; its links are not read`,
      });
    }
    return text;
  };
  // The index.md files the plan may read: those of the documents' and the
  // removed paths' directories, and their parents.
  const wanted = new Set<string>();
  for (const p of [...adds.map((a) => a.path), ...candidates.flat()]) {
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
      await readFile(join(root, path)).then(
        (bytes): Uint8Array | null => bytes,
        (e: NodeJS.ErrnoException) => {
          if (e.code === "ENOENT") return null;
          throw new UsageError(`cannot read ${path}: ${e.message}`);
        },
      ),
    );
  }
  const removes = candidates.map(
    (paths) =>
      paths.find((p) => {
        const dir = posix.dirname(p) === "." ? "" : posix.dirname(p);
        const file = indexOf(dir);
        const text = read(file);
        return text !== null && linksTo(text, file, p);
      }) ?? (paths[0] as string),
  );
  const plan = planToc(read, adds, removes, heading);
  if ("error" in plan) {
    if (plan.code === "usage") throw new UsageError(plan.error);
    throw failure({ ...why(plan.code, plan.path ?? null), error: plan.error });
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
    const rewritten: { path: string; before: string }[] = [];
    try {
      for (const f of order) {
        const full = join(root, f.path);
        if (f.before === null) {
          if ((await createNew(full, f.text)) === "exists") {
            throw changedRefusal([f.path]);
          }
          made.push(f.path);
        } else {
          // Before the write: a write that fails half way is put back too.
          rewritten.push({ path: f.path, before: f.before });
          await writeFile(full, f.text);
        }
      }
    } catch (e) {
      // What was written before it is taken back, so the files agree.
      for (const r of rewritten) {
        await writeFile(join(root, r.path), r.before).catch(() => {});
      }
      for (const m of made) await unlink(join(root, m)).catch(() => {});
      throw e;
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
