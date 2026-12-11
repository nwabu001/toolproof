// Network guard for the hosted scanner. Toolproof connects to addresses that
// users type in, so the server must refuse to reach its own private network
// (cloud metadata endpoints, localhost, internal services).

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class BlockedAddressError extends Error {}

export function privateNetworksAllowed(): boolean {
  return process.env.TOOLPROOF_ALLOW_PRIVATE_NETWORKS === "true";
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inCidr(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/");
  const mask = bits === "0" ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const V4_BLOCKED = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4",
];

export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return V4_BLOCKED.some((c) => inCidr(ip, c));
  if (version === 6) {
    const v = ip.toLowerCase();
    if (v === "::" || v === "::1") return true;
    if (v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("ff")) return true;
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  return true; // not an IP at all: treat as unsafe
}

/** Throws unless the URL is http(s) and resolves only to public addresses. */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedAddressError("That is not a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new BlockedAddressError("Only http:// and https:// MCP servers can be scanned.");
  }
  if (url.username || url.password) {
    throw new BlockedAddressError("Remove the username and password from the URL and use the auth header field instead.");
  }
  if (privateNetworksAllowed()) return url;

  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new BlockedAddressError("The hosted scanner cannot reach localhost or private hostnames. Run Toolproof locally (npm run scan) for local servers.");
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
    throw new BlockedAddressError(`Could not resolve ${host}.`);
  });
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new BlockedAddressError(`${host} points to a private or reserved network address, which the hosted scanner does not reach.`);
  }
  return url;
}

/** fetch() that re-checks every redirect hop against the guard. */
export function guardedFetch(maxRedirects = 3) {
  return async function fetchWithGuard(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    let url = typeof input === "string" || input instanceof URL ? input.toString() : input.url;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      await assertPublicUrl(url);
      const res = await fetch(url, { ...init, redirect: "manual" });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location")!, url).toString();
        if (init?.method && init.method !== "GET" && res.status !== 307 && res.status !== 308) {
          init = { ...init, method: "GET", body: undefined };
        }
        continue;
      }
      return res;
    }
    throw new BlockedAddressError("The server redirected too many times.");
  };
}
