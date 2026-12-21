// Use the same CommonJS simulator as test:sim, compiled afresh into a
// disposable directory so a stale campaign build can never supply outcomes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
export function compile() {
  const out = mkdtempSync(join(tmpdir(), "vigil-replay-"));
  try {
    execFileSync(
      process.execPath,
      [
        require.resolve("typescript/bin/tsc"),
        "-p",
        "tsconfig.sim.json",
        "--outDir",
        out,
      ],
      { cwd: new URL("../../", import.meta.url), timeout: 90000 },
    );
    writeFileSync(join(out, "package.json"), '{"type":"commonjs"}');
    const load = (name) =>
      require(join(out, "src/engine/game/" + name + ".js"));
    return {
      ...load("vigil"),
      ...load("orders"),
      ...load("reducer"),
      ...load("recording"),
      ...load("highlights"),
    };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
