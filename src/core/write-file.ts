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
      const made = await file.stat();
      if (made.uid !== was.uid || made.gid !== was.gid) {
        // Only root can give a file away; others keep their own.
        await file.chown(was.uid, was.gid).catch(() => {});
      }
      await file.chmod(was.mode & 0o7777);
      // On the disk before the name: a power cut must not leave it empty.
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, target);
  } catch (e) {
    await unlink(temporary).catch(() => {});
    throw e;
  }
}
