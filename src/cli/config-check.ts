// The settings of a bundle a command that writes outside documents (log,
// config) needs: adaptrace.yml read, of this data format. Refused as the
// commands that write documents refuse a bundle not migrated.

import { configRefusalOf } from "../checks/conformance";
import { type BundleConfig, readConfig } from "../core/config";
import { failure } from "./shared";

// `config` is the settings as read, when the caller read them itself (to
// change the file from the same text).
export function migratedConfig(
  root: string,
  config: BundleConfig = readConfig(root),
): {
  format: number;
  timezone?: string;
} {
  const refusal = configRefusalOf(root, config);
  if (refusal !== null) throw failure(refusal);
  // configRefusalOf refuses every state but ok.
  if (config.state !== "ok") throw new Error(`${config.state} settings`);
  return config;
}
