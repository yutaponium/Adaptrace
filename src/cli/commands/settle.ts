import type { Command } from "../shared";
import { runRecordCommand } from "./link";

export const settleCommand: Command = {
  name: "settle",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "at", "write", "by", "because", "changed", "ack"],
  run: runRecordCommand,
};
