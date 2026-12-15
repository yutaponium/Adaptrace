// The settings of a bundle a command that writes outside documents (log,
// config) needs: adaptrace.yml read, of this data format. Refused as the
// commands that write documents refuse a bundle not migrated.
import { CONFIG_FILE, FORMAT, readConfig } from "../config";
import { migrateBundleCommand } from "../next-command";
import { why } from "../refusal";
import { failure } from "./shared";

export function migratedConfig(root: string): {
  format: number;
  timezone?: string;
} {
  const config = readConfig(root);
  if (config.state === "invalid") {
    throw failure({
      ...why("invalid-config"),
      error: `${config.message}; fix it by hand`,
    });
  }
  if (config.state === "newer") {
    throw failure({
      ...why("newer-format"),
      error: `${CONFIG_FILE} in ${root} is of a newer data format (${config.format}); update Adaptrace`,
    });
  }
  if (config.state === "missing" || config.format < FORMAT) {
    const command = migrateBundleCommand(root);
    throw failure({
      ...why(
        config.state === "missing" ? "no-config" : "older-format",
        null,
        command,
      ),
      error: `${root} is not migrated to this version yet: run ${command}`,
    });
  }
  return config;
}
