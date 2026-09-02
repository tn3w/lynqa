import { API } from "./config.js"

const enc = new TextEncoder()
const dec = new TextDecoder()

function b64(s) {
	const bin = atob(s)
	const out = new Uint8Array(bin.length)
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
	return out
}

export async function fetchChallenge(sitekey, opts = {}) {
	const res = await fetch(API + "/challenge", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ sitekey, action: opts.action, cdata: opts.cdata }),
	})
	const ch = await res.json()
	if (!ch || !ch.chal || !ch.vm || !ch.code) throw new Error("challenge failed")
	ch.fields = JSON.parse("{" + ch.chal + "}")
	return ch
}

// The VM builds the whole verify body — signals, proof of work, seal — and we
// post it verbatim. Nothing here decides anything.
export async function solve(ch, behaviorJson) {
	const f = ch.fields
	globalThis.__lq = { nonce: f.nonce, exp: f.exp, signature: f.signature }

	const wasm = b64(ch.vm)
	const code = b64(ch.code)
	let mem = null
	const host = (op, a, b, c, cap) => {
		op = op >>> 0
		if (op === ch.ops.eval) {
			const src = dec.decode(new Uint8Array(mem.buffer, a, b))
			let result
			try {
				result = new Function(src)()
			} catch {
				return -1n
			}
			if (typeof result !== "string") return -1n
			const bytes = enc.encode(result)
			if (bytes.length > cap) return -1n
			new Uint8Array(mem.buffer, c, bytes.length).set(bytes)
			return BigInt(bytes.length)
		}
		if (op === ch.ops.time) return BigInt(Math.floor(performance.now()))
		return -1n
	}

	const imports = {}
	imports[ch.import.module] = { [ch.import.name]: host }
	const inst = (await WebAssembly.instantiate(wasm, imports)).instance
	mem = inst.exports[ch.memory]
	const entry = inst.exports[ch.entry]

	const parts = [enc.encode(ch.chal), enc.encode(behaviorJson), wasm, code]
	const frameLen = parts.reduce((n, p) => n + 4 + p.length, 0)
	const ptr = entry(ch.magic.alloc, frameLen, 0) >>> 0
	let o = ptr
	for (const part of parts) {
		new DataView(mem.buffer).setUint32(o, part.length, true)
		new Uint8Array(mem.buffer, o + 4, part.length).set(part)
		o += 4 + part.length
	}

	const out = entry(ch.magic.run, ptr, frameLen) >>> 0
	const view = new DataView(mem.buffer)
	const body = dec.decode(new Uint8Array(mem.buffer, out + 4, view.getUint32(out, true)))
	return (
		await fetch(API + "/verify", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body,
		})
	).json()
}
