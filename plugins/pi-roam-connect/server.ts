import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	AllPeople,
	BACKGROUND_CONTEXT as base,
	bool,
	checkValue,
	defineFacet,
	forbidden,
	type PersonId,
	Request,
	type RequestId,
	type SessionId,
	SessionRequests,
	type SignInId,
	str,
	ThingPlace,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { People, ServerRuntime, serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { agentsHoldWork } from "@earendil-works/pi-roam/v1/server/control";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Access, AccessRequest, Input, p, validate } from "./contract.ts";

// A profile name is a public locator, never a bearer credential. No user-supplied path components.
function profileOf(request: RequestId) {
	return `rc-${createHash("sha256").update(request).digest("hex").slice(0, 32)}`;
}
async function directory(home: string) {
	const dir = join(home, ".pi-roam-connect");
	try {
		await mkdir(dir, { mode: 0o700 });
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
	}
	const st = await lstat(dir);
	if (!st.isDirectory() || st.uid !== process.getuid?.() || (st.mode & 0o077) !== 0)
		throw Error("A private ~/.pi-roam-connect directory is required");
	return dir;
}
// Look up the issued sign-in without opening the credential file. Revocations are live.
const Active = p.local("active", {
	version: 1,
	params: { profile: str() },
	members: { current: bool() },
});
export default defineFacet((host, self) => {
	host.serve(Active, ({ profile }, self) => {
		const rows = self.liveQuery(
			self.get(SignIns, {}).rows.ofIdentity,
			{ provider: "edic.roam.connect", subject: profile },
			{ first: 1 },
		);
		return { current: self.derive([rows], ([{ rows }]) => rows.length === 1) };
	});
	serveRequestTypes(self, [AccessRequest]);
	const running = new Set<RequestId>();
	host.serve(Access, (_, principal, self) => {
		const people = self.get(People, {}),
			signIns = self.get(SignIns, {}),
			runtime = self.registry(ServerRuntime);
		const work = (session: SessionId) => runtime.value.host.root((c) => agentsHoldWork(session, c), base);
		const denied = () => forbidden("Pi Roam Connect: not eligible for this request");
		return {
			recipient: async (_, ctx) => {
				if (principal.kind !== "worker" || !(await work(principal.session))) throw denied();
				return (await people.owner({}, ctx)).person;
			},
			status: async ({ request }, ctx) => {
				if (principal.kind !== "worker" || !(await work(principal.session))) throw denied();
				const row = await (await ctx.get(SessionRequests, { session: principal.session })).read({ request }, ctx);
				if (row.type !== AccessRequest.name) throw denied();
				if (row.status !== "resolved") return { status: row.status, profile: "" };
				const profile = profileOf(request);
				if (running.has(request)) return { status: "provisioning" as const, profile: "" };
				const active = await ctx.get(Active, { profile });
				const file = await lstat(join(runtime.value.home, ".pi-roam-connect", `${profile}.json`)).catch(
					() => undefined,
				);
				return active.current.value &&
					file?.isFile() &&
					(file.mode & 0o077) === 0 &&
					file.uid === process.getuid?.()
					? { status: "ready" as const, profile }
					: { status: "unavailable" as const, profile: "" };
			},
			approve: async ({ request }, ctx) => {
				if (
					principal.kind !== "person" ||
					principal.person !== (await people.owner({}, ctx)).person ||
					running.has(request)
				)
					throw denied();
				running.add(request);
				try {
					const item = withTicks(await ctx.get(Request, { request }), "view", "respond");
					if (!item) throw denied();
					const view = await item.read({}, ctx);
					if (
						view.type !== AccessRequest.name ||
						view.outcome ||
						!view.canAnswer ||
						!view.conversation ||
						view.conversation.session !== view.workspace ||
						checkValue(Input, view.input)
					)
						throw denied();
					const { session } = view.conversation;
					if (!(await work(session))) throw denied();
					const input = view.input as Input;
					validate(input);
					const share = withTicks(await ctx.get(Workspace, { workspace: session }), "share");
					if (!share) throw denied();
					for (const { thing } of input.permissions) {
						if ((await ctx.get(ThingPlace, { thing })).workspace.value !== session) throw denied();
					}
					const all = await ctx.get(AllPeople, {});
					// Only the profile name is returned to the worker.
					const port = runtime.value.listening()?.port;
					if (!port) throw denied();
					const dir = await directory(runtime.value.home),
						profile = profileOf(request);
					const target = join(dir, `${profile}.json`),
						temp = join(dir, `.${randomUUID()}`);
					// Native settlement arbitrates concurrent approve/decline. A generic answer never invokes provisioning.
					const result = await item.answer({ answer: {} }, ctx);
					if (result?.kind !== "resolved" || !result.answers.some((a) => a.person === principal.person))
						throw denied();
					let person: PersonId | undefined, signIn: SignInId | undefined;
					try {
						person = await people.createPerson(
							{
								name: input.name,
								madeBy: { kind: "person", person: principal.person },
							},
							base,
						);
						for (const { thing, role } of input.permissions)
							await share.setRole({ party: { kind: "person", person }, thing, role }, base);
						const issued = await signIns.issue(
							{
								person,
								name: input.name,
								provider: "edic.roam.connect",
								subject: profile,
								label: profile,
								kind: "device",
							},
							base,
						);
						signIn = issued.signIn;
						await writeFile(temp, JSON.stringify({ port, person, token: issued.token }), {
							flag: "wx",
							mode: 0o600,
							flush: true,
						});
						// Publish only after flushing. A hard link never replaces an existing profile.
						await link(temp, target);
						return profile;
					} catch {
						if (person && signIn)
							await signIns
								.revoke({ person, signIn }, base)
								.catch(() => console.error("Pi Roam Connect: sign-out cleanup failed"));
						if (person)
							await all
								.removePerson({ person }, base)
								.catch(() => console.error("Pi Roam Connect: remove incomplete Person in All people"));
						throw Error("Provisioning failed; check All people and make a new request");
					} finally {
						await unlink(temp).catch(() => {});
					}
				} finally {
					running.delete(request);
				}
			},
		};
	});
});
