// VS Code can open this folder as "c:\..." on Windows. Vitest then loads itself twice (c: and C:) and
// finds no tests. Starting it from the real path avoids that.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

const cwd = realpathSync.native(process.cwd());
const { status } = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(status ?? 1);
