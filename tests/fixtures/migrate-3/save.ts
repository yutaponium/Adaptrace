// Saves what stale, impact and progress of another tree, one that reads
// format 2, tell of ok/ (README.md):
//   bun tests/fixtures/migrate-3/save.ts <tree>
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const tree = process.argv[2];
if (tree === undefined) throw new Error("give the tree to run");
const dir = join(import.meta.dir, "ok");

async function ask(...args: string[]): Promise<unknown> {
  const cli = join(resolve(tree as string), "src/cli.ts");
  const run = Bun.spawn(
    ["bun", cli, ...args, "--bundle", dir, "--format", "json"],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [out, err] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  if (out === "") throw new Error(`${args.join(" ")}: ${err}`);
  return JSON.parse(out);
}

const documents = readdirSync(dir, { recursive: true })
  .map(String)
  .filter((p) => p.endsWith(".md") && p !== "index.md")
  .sort();
const each = async (command: string, paths: string[]) => {
  const out: Record<string, unknown> = {};
  for (const path of paths) out[path] = await ask(command, path);
  return out;
};
const saved = {
  stale: await ask("stale"),
  impact: await each("impact", documents),
  progress: await each(
    "progress",
    documents.filter((p) => p.startsWith("change-requests/")),
  ),
};
await Bun.write(
  join(import.meta.dir, "ok.before.json"),
  `${JSON.stringify(saved, null, 2)}\n`,
);
