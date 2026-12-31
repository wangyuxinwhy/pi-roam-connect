// Give all fixtures a disposable home, including browser caches and the profile store.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "connect-test-"));
const ax = process.argv.includes("--ax");
const chrome = process.argv.includes("--chrome");
try {
	// Mirror a fetched source: the host SDK lives outside the plugin checkout.
	const source = join(dir, "pi-roam-connect");
	for (const path of ["plugins", "package.json", "packages/connect/package.json"])
		cpSync(path, join(source, path), { recursive: true });
	const files = readdirSync("test")
		.filter((f) => f.endsWith(".test.ts") && (chrome || f !== "page.test.ts"))
		.map((f) => `test/${f}`);
	const child = spawnSync(
		process.execPath,
		[
			"--import",
			"@earendil-works/pi-roam/v1/testing/register",
			...(ax ? ["test/ax.ts"] : ["--test", "--test-timeout=90000", "--test-concurrency=1", ...files]),
		],
		{
			stdio: "inherit",
			env: {
				...process.env,
				HOME: dir,
				CONNECT_TEST_SOURCE: source,
				TMPDIR: dir,
				PI_ROAM_CONNECT_PROFILE: "",
				PI_ROAM_BROWSER_TESTS: chrome ? "1" : "",
			},
		},
	);
	if (child.error) throw child.error;
	process.exitCode = child.status ?? 1;
} finally {
	rmSync(dir, { force: true, recursive: true });
}
