// Replaces a file whole: another process, or a run that stops half way,
// sees the old text or the new one, never a part of it. The text goes to a
// temporary file in the same directory, which then takes the file's name.
import { randomBytes } from "node:crypto";
import {
  access,
  constants,
  open,
  realpath,
  rename,
  stat,
  unlink,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";

// The longest name most file systems take, in bytes.
const MAX_NAME = 255;

// Hidden and not ending in .md: one left by a killed run is not read as a
// document, nor listed by unrecorded. The file's name is cut when the whole
// would be too long.
function temporaryName(name: string): string {
  const tail = `.${randomBytes(6).toString("hex")}.tmp`;
  let kept = name;
  while (Buffer.byteLength(`.${kept}${tail}`) > MAX_NAME) {
    kept = [...kept].slice(0, -1).join("");
  }
  return `.${kept}${tail}`;
}

interface Access {
  uid: number;
  gid: number;
  mode: number;
}

// Gives the new file the owner, group and permissions of the old one.
// Exported for its test: another user's file needs a second user.
export async function keepAccess(
  file: {
    stat(): Promise<Access>;
    chown(uid: number, gid: number): Promise<void>;
    chmod(mode: number): Promise<void>;
  },
  was: Access,
): Promise<void> {
  const made = await file.stat();
  if (made.uid !== was.uid || made.gid !== was.gid) {
    // Only root can give a file away, but its owner can give it to a group
    // they are in: the group is kept alone when both cannot be.
    await file
      .chown(was.uid, was.gid)
      .catch(() => file.chown(made.uid, was.gid))
      .catch(() => {});
  }
  const now = await file.stat();
  let mode = was.mode & 0o7777;
  // In another group, what the old group could do is not for this one: it
  // gets what everyone has. Nor do setuid and setgid pass to another.
  if (now.gid !== was.gid) mode = (mode & ~0o2070) | ((mode & 0o007) << 3);
  if (now.uid !== was.uid) mode &= ~0o4000;
  // Only when it differs: some mounts refuse any chmod.
  if ((now.mode & 0o7777) !== mode) await file.chmod(mode);
}

// On Windows, a file that another program has open for a moment (a virus
// scanner, an indexer, an editor) cannot be replaced: tried again for about
// a second. Elsewhere these errors do not pass, so they are thrown at once.
export async function retryBusy(
  replace: () => Promise<void>,
  windows = process.platform === "win32",
): Promise<void> {
  for (let wait = 10; ; wait *= 2) {
    try {
      return await replace();
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? "";
      const busy = ["EPERM", "EACCES", "EBUSY"].includes(code);
      if (!windows || !busy || wait > 640) throw e;
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}

// The file must be there. A failure is thrown, with the old text kept.
export async function replaceFile(full: string, text: string): Promise<void> {
  // Through a symbolic link, as reading goes: the link itself stays.
  const target = await realpath(full);
  // A rename asks only the directory, so a read-only file is refused here.
  await access(target, constants.W_OK);
  const was = await stat(target);
  const temporary = join(dirname(target), temporaryName(basename(target)));
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(text);
      await keepAccess(file, was);
      // On the disk before the name: a power cut must not leave it empty.
      await file.sync();
    } finally {
      await file.close();
    }
    await retryBusy(() => rename(temporary, target));
  } catch (e) {
    await unlink(temporary).catch(() => {});
    throw e;
  }
}
