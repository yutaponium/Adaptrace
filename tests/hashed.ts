// A test helper: adds the content hash to the latest records of the
// documents of a bundle copied for a test, as stamp --backfill does, but
// without the git check. Since v3.0.0, commands that write a record refuse
// a document whose latest record has no hash (the fixtures were written
// before hashes).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { latestRecords } from "../src/drift";
import { editFrontmatter, parseDocument } from "../src/frontmatter";
import { recordHash, textHashedStamp } from "../src/hash";

// `only` picks the documents (bundle paths); default all. With `again`, a
// hash there is replaced with the one of the content now, as for a fixture
// edited by the test before it runs the command.
export async function hashRecords(
  dir: string,
  only: (path: string) => boolean = () => true,
  again = false,
): Promise<void> {
  const bundle = await loadBundle(dir);
  for (const c of bundle.concepts.values()) {
    if (!only(c.path)) continue;
    const file = join(bundle.root, c.path);
    const before = readFileSync(file, "utf8");
    const parsed = parseDocument(before);
    if (!parsed.ok || parsed.frontmatter === null) continue;
    const fm = parsed.frontmatter;
    const latest = latestRecords(fm);
    if (latest.length === 0) continue;
    if (latest.some((e) => typeof e !== "object")) continue;
    if (!again && latest.some((e) => recordHash(e).kind !== "none")) continue;
    const hashed = (e: unknown) =>
      textHashedStamp(e as Record<string, unknown>, before, c.path);
    const set: Record<string, unknown> = {};
    if (latest.includes(fm.generated)) set.generated = hashed(fm.generated);
    const v = fm.verified;
    if (
      Array.isArray(v) ? v.some((e) => latest.includes(e)) : latest.includes(v)
    ) {
      set.verified = Array.isArray(v)
        ? v.map((e) => (latest.includes(e) ? hashed(e) : e))
        : hashed(v);
    }
    // A review request among the latest records takes the hash as well.
    const r = fm.review_requested;
    if (Array.isArray(r) && r.some((e) => latest.includes(e))) {
      set.review_requested = r.map((e) => (latest.includes(e) ? hashed(e) : e));
    }
    writeFileSync(file, editFrontmatter(before, set));
  }
}
