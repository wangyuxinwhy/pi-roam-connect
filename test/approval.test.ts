import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AllPeople, BACKGROUND_CONTEXT as ctx, Request, RequestInbox, withTicks } from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	builtInPlugin,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { Access, AccessRequest } from "../plugins/pi-roam-connect/contract.ts";

const root = process.env.CONNECT_TEST_SOURCE ?? fileURLToPath(new URL("../plugins/pi-roam-connect/", import.meta.url));
it("real agent request → owner decision → independent node with two native grants", async () => {
	const pi = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, ctx);
	try {
		const me = await owner(pi, ctx),
			client = await pi.client(me, ctx);
		const h = await testHarness(pi, { plugins: [root, builtInPlugin("docs")] }, ctx);
		try {
			const workspace = h.workspace;
			const make = async (name: string) =>
				pi.host.root(
					async (c) =>
						(
							await makeThing(
								await c.get(Things, {}),
								DocumentKind,
								{
									workspace,
									name,
									by: { kind: "person", person: me.person },
									input: { markdown: name },
								},
								c,
							)
						).thing,
					ctx,
				);
			const source = await make("Source"),
				dest = await make("Report"),
				other = await make("Private");
			const ask = async (code: string) => {
				h.respond([
					fauxAssistantMessage([fauxToolCall("codemode", { code })], {
						stopReason: "toolUse",
					}),
					fauxAssistantMessage([fauxText("done")]),
				]);
				assert.equal((await h.ask("Run a test.", ctx)).status, "done");
				return h.results().at(-1)?.text ?? "";
			};
			const request = async (name: string) => {
				const args = {
					name,
					why: "Prepare test reports",
					permissions: [
						{ thing: source, role: "viewer" },
						{ thing: dest, role: "participant" },
					],
				};
				const receipt = await ask(`return await tools.pi_roam_connect__request(${JSON.stringify(args)})`);
				assert.match(receipt, /open/);
				assert.ok(receipt.includes(workspace) && receipt.includes("conversation"));
				assert.doesNotMatch(receipt, /token/i);
				const inbox = await client.get(RequestInbox, {}, ctx);
				const item = (await inbox.page({ closed: false, limit: 10 }, ctx)).rows.find(
					(r) => r.type === AccessRequest.name,
				);
				assert.ok(item);
				return { request: item.request };
			};
			const guide = await ask(
				`return (await tools.pi__docs__tools__read({doc:"edic.roam.connect:bootstrap"})).text.slice(0,60)`,
			);
			assert.match(guide, /Build a Pi Roam program/);
			assert.ok([...h.sections().values()].some((section) => section.includes("edic.roam.connect:bootstrap")));
			const access = await client.get(Access, {}, ctx);
			const key = await request("Reporter");
			const outsider = await person(pi, { name: "Not owner", in: [workspace], role: "admin" }, ctx);
			const guest = await pi.client(outsider, ctx);
			await assert.rejects((await guest.get(Access, {}, ctx)).approve(key, ctx));
			const [profile] = await Promise.all([access.approve(key, ctx), assert.rejects(access.approve(key, ctx))]);
			assert.match(profile, /^rc-[0-9a-f]{32}$/);
			await assert.rejects(access.approve(key, ctx));
			const target = join(pi.home, ".pi-roam-connect", `${profile}.json`);
			assert.equal((await stat(target)).mode & 0o777, 0o600);
			const { stdout } = await promisify(execFile)(
				process.execPath,
				["test/use-profile.ts", profile, workspace, source, dest, other],
				{ env: { HOME: pi.home }, timeout: 18000 },
			);
			assert.equal(stdout.trim(), "PASS");
			const doc = withTicks(await client.get(DocumentKind.contract, { thing: dest, workspace }, ctx), "read");
			assert.ok(doc);
			assert.equal((await doc.readText({}, ctx)).markdown, "Complete");
			const status = await ask(`return await tools.pi_roam_connect__status(${JSON.stringify(key)})`);
			assert.ok(status.includes(profile));
			assert.doesNotMatch(status, /token/i);
			// Compare privately against this fixture's secret. Never put it into assertion diagnostics.
			const secret = JSON.parse(await readFile(target, "utf8")).token;
			assert.ok(typeof secret === "string" && secret.length > 0);
			assert.ok(!JSON.stringify(h.results()).includes(secret));
			const people = await client.get(AllPeople, {}, ctx);
			const roster = async () => {
				const list = await people.list.watch(ctx);
				await list.stop();
				return list.value.rows;
			};
			const matches = (await roster()).filter((r) => r.name === "Reporter");
			assert.equal(matches.length, 1);
			assert.equal(matches[0].roleCount, 2);
			await people.removePerson({ person: matches[0].person }, ctx);
			const revoked = await ask(`return await tools.pi_roam_connect__status(${JSON.stringify(key)})`);
			assert.match(revoked, /unavailable/);
			// A file already exists: publishing must not overwrite it or leave a live Person/SignIn.
			const fail = await request("Failed grant");
			const hash = createHash("sha256").update(fail.request).digest("hex").slice(0, 32);
			await writeFile(join(pi.home, ".pi-roam-connect", `rc-${hash}.json`), "occupied", { mode: 0o600, flag: "wx" });
			await assert.rejects(access.approve(fail, ctx), /Provisioning failed/);
			assert.ok(!(await roster()).some((r) => r.name === "Failed grant"));
			assert.match(await ask(`return await tools.pi_roam_connect__status(${JSON.stringify(fail)})`), /unavailable/);
			const bypass = await request("Generic answer");
			const generic = withTicks(await client.get(Request, bypass, ctx), "respond");
			assert.ok(generic);
			await generic.answer({ answer: {} }, ctx);
			await assert.rejects(access.approve(bypass, ctx));
			assert.ok(!(await roster()).some((r) => r.name === "Generic answer"));
			const decline = await request("Decline me");
			const ref = withTicks(await client.get(Request, decline, ctx), "respond");
			assert.ok(ref);
			await ref.decline({}, ctx);
			await assert.rejects(access.approve(decline, ctx));
		} finally {
			await h.close(ctx);
		}
	} finally {
		await pi.close(ctx);
	}
});
