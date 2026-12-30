import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { callerKey, makeThing, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testHarness,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const root = process.env.CONNECT_TEST_SOURCE ?? fileURLToPath(new URL("../plugins/pi-roam-connect/", import.meta.url));
for (const phone of [false, true])
	it(
		phone ? "decline from the phone Inbox in Chrome" : "approval from the native Inbox in Chrome",
		{ skip: BROWSER_SKIP },
		async () => {
			const page = await openPage(
				{
					plugins: [root, TEST_MODEL_PROVIDER],
					as: owner,
					viewport: phone ? PHONE : DESKTOP,
					ownServer: "dedicated session worker",
				},
				ctx,
			);
			const pi = page.server,
				b = page.browser;
			const wait = async (selector: string) => {
				for (let i = 0; i < 70; i++) {
					if (await b.evaluate(`!!document.querySelector('${selector}')`)) return;
					await sleep(90);
				}
				assert.fail(
					selector +
						" " +
						(await b.evaluate("document.body.innerText.slice(-460)")) +
						JSON.stringify(b.errors).slice(-260),
				);
			};
			try {
				const h = await testHarness(pi, { plugins: [root] }, ctx);
				try {
					const make = async (name: string) =>
						pi.host.root(
							async (c) =>
								(
									await makeThing(
										await c.get(Things, {}),
										DocumentKind,
										{
											workspace: h.workspace,
											name,
											by: { kind: "person", person: page.as.person },
											input: { markdown: name },
										},
										c,
									)
								).thing,
							ctx,
						);
					const access = await pi.host.get(
						SessionAccess,
						{ session: h.session, callerKey: callerKey(page.as) },
						ctx,
					);
					const agentThing = access.answer.value?.agentThing;
					assert.ok(agentThing);
					const args = {
						name: "Document watcher",
						why: "Send one diff to this conversation after 3 seconds of quiet.",
						permissions: [
							{ thing: await make("Release notes"), role: "viewer" },
							{ thing: agentThing, role: "participant" },
						],
					};
					const code = `return await tools.pi_roam_connect__request(${JSON.stringify(args)})`;
					h.respond([
						fauxAssistantMessage([fauxToolCall("codemode", { code })], {
							stopReason: "toolUse",
						}),
						fauxAssistantMessage([fauxText("done")]),
					]);
					assert.equal((await h.ask("Test the approval form.", ctx)).status, "done");
					assert.match(h.results()[0]?.text ?? "", /open/);
					const workspace = (await thingsStore(pi.host, ctx)).pi;
					await page.open(`/w/${workspace}/-/~inbox?app=pi.coding.app`);
					await wait("[data-coding-inbox-row]");
					await b.click("[data-coding-inbox-row]");
					await wait("[data-pi-roam-connect-approve]:not(:disabled)");
					await sleep(500);
					if (process.env.PI_ROAM_CONNECT_SHOT)
						await b.screenshot(
							phone ? `${process.env.PI_ROAM_CONNECT_SHOT}.phone.png` : process.env.PI_ROAM_CONNECT_SHOT,
						);
					const text = String(await b.evaluate("document.body.innerText"));
					for (const title of ["Document watcher", "Release notes", "read transcripts", "Viewer", "Participant"])
						assert.ok(text.includes(title), text);
					if (phone) {
						assert.equal(await b.evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
						await b.click("[data-pi-roam-connect-decline]");
						for (let i = 0; i < 50; i++) {
							await sleep(90);
							if (await b.evaluate('!document.querySelector("[data-pi-roam-connect-approve]")')) {
								assert.deepEqual(await readdir(join(pi.home, ".pi-roam-connect")).catch(() => []), []);
								assert.deepEqual(b.errors, []);
								return;
							}
						}
						assert.fail(String(await b.evaluate("document.body.innerText.slice(-300)")));
					}
					await b.click("[data-pi-roam-connect-approve]");
					for (let i = 0; i < 80; i++) {
						const files = await readdir(join(pi.home, ".pi-roam-connect")).catch(() => []);
						if (files.some((f) => /^rc-.*\.json$/.test(f))) {
							assert.deepEqual(b.errors, []);
							return;
						}
						await sleep(80);
					}
					assert.fail(String(await b.evaluate("document.body.innerText.slice(-500)")));
				} finally {
					await h.close(ctx);
				}
			} finally {
				await page.close(ctx);
			}
		},
	);
