// `adaptrace init`: a new bundle with the OKF reserved files and a folder per
// common type (ADR-014). Only creates what is missing; never overwrites.
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { SKIPPED_DIRS } from "../core/bundle";
import { CONFIG_FILE, configText } from "../core/config";

export const FOLDERS = [
  { dir: "requirements", title: "Requirements" },
  { dir: "decisions", title: "Decisions" },
  { dir: "tasks", title: "Tasks" },
  { dir: "risks", title: "Risks" },
  { dir: "meetings", title: "Meetings" },
  { dir: "communications", title: "Communications" },
] as const;

export interface InitResult {
  created: string[];
  // Files that already existed and were left as they were.
  skipped: string[];
  // A bundle that was there without adaptrace.yml: not created, since its
  // documents may follow older rules (adaptrace migrate creates it).
  unmigrated: boolean;
}

function initFiles(
  title: string,
  today: string,
  timezone: string | undefined,
): { path: string; text: string }[] {
  const toc = FOLDERS.map((f) => `* [${f.title}](${f.dir}/index.md)`).join(
    "\n",
  );
  return [
    {
      path: "index.md",
      text: `---\nokf_version: "0.2"\n---\n\n# ${title}\n\n${toc}\n`,
    },
    // The data format (ADR-082): a new bundle follows this version's rules.
    // The time zone the times are written in (ADR-112).
    { path: CONFIG_FILE, text: configText(timezone) },
    {
      path: "log.md",
      text: `# Log\n\n## ${today}\n\n* **Initialization**: created the bundle with \`adaptrace init\`\n`,
    },
    ...FOLDERS.map((f) => ({
      path: `${f.dir}/index.md`,
      text: `# ${f.title}\n`,
    })),
  ];
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null)) !== null;
}

// Whether a bundle was there: a Markdown file other than a README.md at
// the root (index.md, log.md, or a document), or one in a directory under
// it (OKF does not require the root index.md). The directories loadBundle
// skips are not entered.
async function hasBundle(root: string): Promise<boolean> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  if (
    entries.some(
      (e) =>
        e.isFile() &&
        e.name.endsWith(".md") &&
        e.name.toLowerCase() !== "readme.md",
    )
  ) {
    return true;
  }
  const below = async (dir: string): Promise<boolean> => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(
      () => [],
    )) {
      if (e.isDirectory()) {
        if (SKIPPED_DIRS.has(e.name)) continue;
        if (await below(join(dir, e.name))) return true;
      } else if (
        e.isFile() &&
        e.name.endsWith(".md") &&
        e.name.toLowerCase() !== "readme.md"
      ) {
        return true;
      }
    }
    return false;
  };
  for (const e of entries) {
    if (e.isDirectory() && !SKIPPED_DIRS.has(e.name)) {
      if (await below(join(root, e.name))) return true;
    }
  }
  return false;
}

export async function init(
  root: string,
  options: { title: string; today: string; timezone?: string },
): Promise<InitResult> {
  const result: InitResult = { created: [], skipped: [], unmigrated: false };
  const existing = await hasBundle(root);
  for (const file of initFiles(
    options.title,
    options.today,
    options.timezone,
  )) {
    const full = join(root, file.path);
    if (file.path === CONFIG_FILE && existing && !(await exists(full))) {
      result.unmigrated = true;
      continue;
    }
    if (await exists(full)) {
      result.skipped.push(file.path);
      continue;
    }
    await mkdir(dirname(full), { recursive: true });
    // "wx" fails instead of overwriting if the file appeared meanwhile.
    await writeFile(full, file.text, { flag: "wx" });
    result.created.push(file.path);
  }
  return result;
}
