import type { Command } from "../shared";
import { runRecordCommand } from "./link";

export const reviewCommand: Command = {
  name: "review",
  takesDocument: true,
  extraPositionals: 0,
  options: [
    "format",
    "at",
    "write",
    "by",
    "because",
    "meaning-changed",
    "files",
    "ack",
    "keep-requests",
    "body-file",
    "expect-sha256",
  ],
  run: runRecordCommand,
};
