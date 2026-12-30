import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	BACKGROUND_CONTEXT as base,
	type Ctx,
	createHost,
	type Host,
	Me,
	type PiRoamPrincipal,
	webSocketLink,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { WebSocket } from "@earendil-works/pi-roam/v1/server";

type Client = Host<PiRoamPrincipal>;
type Run<T> = (ctx: Ctx<PiRoamPrincipal>) => Promise<T>;
export type ConnectionOptions = (
	| { profile?: string; url?: never; token?: never }
	| { profile?: never; url: string; token: string }
) & {
	signal?: AbortSignal;
	facets?: Parameters<Client["load"]>[0];
};
async function credentials(o: ConnectionOptions) {
	if (o.url !== undefined || o.token !== undefined) {
		if (o.profile !== undefined || !o.url || !o.token) throw Error("Supply a profile OR a URL and token");
		if (!URL.canParse(o.url)) throw Error("Invalid Pi URL");
		const u = new URL(o.url);
		if (
			u.username ||
			u.password ||
			u.search ||
			u.hash ||
			u.pathname !== "/chord" ||
			!(u.protocol === "wss:" || (u.protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)))
		)
			throw Error("Use wss://host/chord or loopback ws://");
		return { url: u.href, token: o.token, person: undefined };
	}
	const profile = o.profile ?? process.env.PI_ROAM_CONNECT_PROFILE;
	if (typeof profile !== "string" || !/^rc-[a-f0-9]{32}$/.test(profile))
		throw Error("Choose a Pi Roam Connect profile");
	const dir = join(homedir(), ".pi-roam-connect");
	const folder = await lstat(dir);
	if (!folder.isDirectory() || folder.mode & 0o077 || folder.uid !== process.getuid?.())
		throw Error("Expected a private Pi Roam Connect directory");
	const file = await open(
		join(dir, `${profile}.json`),
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);
	try {
		const st = await file.stat();
		if (!st.isFile() || st.mode & 0o077 || st.uid !== process.getuid?.() || st.size > 4096) throw Error();
		const { port, person, token } = JSON.parse(await file.readFile("utf8"));
		if (
			!Number.isInteger(port) ||
			port < 1 ||
			port > 65535 ||
			typeof token !== "string" ||
			!token ||
			typeof person !== "string" ||
			!person
		)
			throw Error();
		return {
			url: `ws://127.0.0.1:${port}/chord`,
			token: token as string,
			person: person as string,
		};
	} catch {
		throw Error("Invalid or insecure Pi Roam Connect profile");
	} finally {
		await file.close();
	}
}
async function openHost(options: ConnectionOptions) {
	options.signal?.throwIfAborted();
	const { url, token, person } = await credentials(options);
	const gone = new AbortController();
	const signal = options.signal ? AbortSignal.any([options.signal, gone.signal]) : gone.signal;
	signal.throwIfAborted();
	const ctx = withAbortSignal(signal, base);
	const host = createHost<PiRoamPrincipal>({
		onError: (e) => console.error("Chord:", e.kind),
	});
	const stop = () => {
		void host.close(base).catch(() => {});
	};
	try {
		const socket = new WebSocket(url, {
			headers: { authorization: `Bearer ${token}` },
			followRedirects: false,
			handshakeTimeout: 10000,
		});
		const dropped = () => gone.abort(Error("Pi connection lost or refused"));
		socket.once("close", dropped);
		socket.once("error", dropped);
		// The peer is Pi. Pi authenticates this client independently.
		host.connect(webSocketLink(socket), { principal: { kind: "server" } }, ctx);
		signal.addEventListener("abort", stop, { once: true });
		const report = await host.load(options.facets ?? [], ctx);
		if (report.failed.length) throw Error(`Facet failed: ${report.failed[0].plugin}`);
		// Do not run user code on a merely open transport. Wait for a bound Me.
		const ref = await host.get(Me, {}, ctx, { readyTimeout: 10000 });
		const me = ref.me.value;
		ref.release();
		if (person && (me.kind !== "person" || person !== me.person)) throw Error("Profile identity mismatch");
		signal.throwIfAborted();
		return { host, ctx };
	} catch (error) {
		await host.close(base);
		throw signal.reason ?? error;
	}
}
/** The caller owns the original Chord host. Close it with host.close(BACKGROUND_CONTEXT). */
export async function connect(options: ConnectionOptions = {}): Promise<Client> {
	return (await openHost(options)).host;
}
/** Run once in a native root scope. A returned reference ends with that scope. */
export function withRoam<T>(fn: Run<T>): Promise<T>;
export function withRoam<T>(options: ConnectionOptions, fn: Run<T>): Promise<T>;
export async function withRoam<T>(options: ConnectionOptions | Run<T>, fn?: Run<T>): Promise<T> {
	const run = typeof options === "function" ? options : fn;
	if (!run) throw TypeError("A callback is required");
	const { host, ctx } = await openHost(typeof options === "function" ? {} : options);
	try {
		return await host.root(run, ctx);
	} finally {
		await host.close(base);
	}
}
