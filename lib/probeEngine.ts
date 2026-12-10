import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { performance } from "node:perf_hooks";

export interface ProbeSampleResult {
    index: number;
    kind: "cold" | "warm";
    ms: number;
    status: number;
}

export interface ProbePhaseTimings {
    dnsMs: number;
    tcpMs: number;
    tlsMs: number;
    ttfbMs: number;
}

export interface ProbeExecutionResult {
    url: string;
    normalizedUrl: string;
    hostname: string;
    resolvedIp: string;
    probeOrigin: string;
    timestamp: string;
    httpStatus: number;
    coldMs: number;
    phases: ProbePhaseTimings;
    samples: ProbeSampleResult[];
    stats: {
        min: number;
        avg: number;
        p50: number;
        p95: number;
        max: number;
    };
    headers: Record<string, string>;
}

export interface GlobalProbeNodeResult {
    id: string;
    country: string;
    city: string;
    continent: string;
    network: string;
    asn: number;
    status: "finished" | "failed";
    statusCode: number | null;
    resolvedAddress: string | null;
    dnsMs: number;
    tcpMs: number;
    tlsMs: number;
    ttfbMs: number;
    totalMs: number;
    edgePop: string | null;
}

export interface GlobalProbeResult {
    measurementId: string;
    target: string;
    normalizedUrl: string;
    timestamp: string;
    probes: GlobalProbeNodeResult[];
}

export type RequestHeaders = Record<string, string | string[] | undefined>;

const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

const BLOCKED_HOSTNAMES = new Set([
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata.goog",
]);

const SAFE_HEADER_ALLOWLIST = [
    "cf-ray",
    "cf-cache-status",
    "x-vercel-id",
    "x-vercel-cache",
    "x-cache",
    "x-amz-cf-pop",
    "x-served-by",
    "fly-request-id",
    "server",
    "via",
    "alt-svc",
] as const;

const VALIDATION_MARKERS = [
    "blocked",
    "permitted",
    "Invalid URL",
    "valid URL",
    "hostname",
    "restricted",
    "resolve",
];

/*
 * DOCU: Tells if an error message comes from input validation, so routes can answer 400 instead of 502
 * @param {string} message - Error message thrown by the probe engine
 * @returns {boolean} - True for validation and blocked target errors
 *
 */
export function isValidationError(message: string): boolean {
    return VALIDATION_MARKERS.some((marker) => message.includes(marker));
}

/*
 * DOCU: Builds a probe origin label from the edge headers of the incoming request
 * @param {RequestHeaders} reqHeaders - Incoming request headers
 * @returns {string} - Origin label such as SIN1 · VERCEL
 *
 */
export function detectProbeOrigin(reqHeaders?: RequestHeaders): string {
    const vercelId = reqHeaders?.["x-vercel-id"];
    if (typeof vercelId === "string" && vercelId.length > 0) {
        const pop = vercelId.split("::")[0]?.split("-")[0];
        if (pop) return `${pop.toUpperCase()} · VERCEL`;
    }

    const flyRegion = reqHeaders?.["fly-region"];
    if (typeof flyRegion === "string" && flyRegion.length > 0) {
        return `${flyRegion.toUpperCase()} · FLY.IO`;
    }

    const cfRay = reqHeaders?.["cf-ray"];
    if (typeof cfRay === "string" && cfRay.includes("-")) {
        const colo = cfRay.split("-").pop();
        if (colo) return `${colo.toUpperCase()} · CLOUDFLARE`;
    }

    const regionEnv =
        process.env.CLOUD_REGION ||
        process.env.VERCEL_REGION ||
        process.env.FLY_REGION ||
        process.env.AWS_REGION;
    if (regionEnv) {
        return `${regionEnv.toUpperCase()} · SERVER`;
    }

    if (process.env.K_SERVICE) {
        return "CLOUD RUN · SERVER";
    }

    return "HOST SERVER · NODE";
}

function ipv4ToInt(ip: string): number | null {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;

    let num = 0;
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return null;
        const octet = Number(part);
        if (octet < 0 || octet > 255) return null;
        num = (num << 8) | octet;
    }
    return num >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
    const n = ipv4ToInt(ip);
    if (n === null) return true;

    const first = (n >>> 24) & 0xff;
    const second = (n >>> 16) & 0xff;
    const third = (n >>> 8) & 0xff;

    if (first === 0) return true;
    if (first === 10) return true;
    if (first === 100 && second >= 64 && second <= 127) return true;
    if (first === 127) return true;
    if (first === 169 && second === 254) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    if (first === 192 && second === 0 && third === 0) return true;
    if (first === 192 && second === 0 && third === 2) return true;
    if (first === 192 && second === 168) return true;
    if (first === 198 && (second === 18 || second === 19)) return true;
    if (first === 198 && second === 51 && third === 100) return true;
    if (first === 203 && second === 0 && third === 113) return true;
    if (first >= 224) return true;
    return false;
}

function isBlockedIpv6(rawIp: string): boolean {
    const ip = rawIp.toLowerCase().split("%")[0];

    if (ip === "::" || ip === "::1" || ip === "0:0:0:0:0:0:0:0" || ip === "0:0:0:0:0:0:0:1") {
        return true;
    }

    if (ip.startsWith("::ffff:")) {
        const rest = ip.slice(7);
        if (net.isIPv4(rest)) {
            return isBlockedIpv4(rest);
        }

        const hexParts = rest.split(":");
        if (hexParts.length === 2) {
            const hi = Number.parseInt(hexParts[0], 16);
            const lo = Number.parseInt(hexParts[1], 16);
            if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
                const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
                return isBlockedIpv4(ipv4);
            }
        }
        return true;
    }

    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(ip)) return true;
    if (ip.startsWith("ff")) return true;

    return false;
}

/*
 * DOCU: Checks if an IP address is private, loopback, link-local, reserved or invalid
 * @param {string} ip - IPv4 or IPv6 address
 * @returns {boolean} - True when the address must not be probed
 *
 */
export function isBlockedIpAddress(ip: string): boolean {
    const version = net.isIP(ip);
    if (version === 4) return isBlockedIpv4(ip);
    if (version === 6) return isBlockedIpv6(ip);
    return true;
}

/*
 * DOCU: Parses user input into a safe http or https URL
 * @param {string} rawInput - URL or hostname typed by the user
 * @returns {URL} - Validated URL object
 * @throws {Error} - Bad format, bad protocol, credentials, blocked port, blocked hostname or blocked IP
 *
 */
export function normalizeAndValidateUrl(rawInput: string): URL {
    if (typeof rawInput !== "string") {
        throw new Error("Target URL must be a string.");
    }

    const trimmed = rawInput.trim();
    if (!trimmed || trimmed.length > 2048) {
        throw new Error("Please provide a valid URL between 1 and 2048 characters.");
    }

    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;

    let parsed: URL;
    try {
        parsed = new URL(withScheme);
    } catch {
        throw new Error("Invalid URL format. Example: https://cloudflare.com");
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Only http:// and https:// protocols are permitted.");
    }
    if (parsed.username || parsed.password) {
        throw new Error("Embedded credentials in URLs are not permitted.");
    }
    if (!ALLOWED_PORTS.has(parsed.port)) {
        throw new Error("Only standard web ports (80, 443, 8080, 8443) are permitted.");
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!hostname) {
        throw new Error("URL must include a valid hostname.");
    }

    if (
        BLOCKED_HOSTNAMES.has(hostname) ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".local") ||
        hostname.endsWith(".internal") ||
        hostname.endsWith(".arpa")
    ) {
        throw new Error("Loopback and private internal hostnames are blocked.");
    }

    if (net.isIP(hostname) !== 0 && isBlockedIpAddress(hostname)) {
        throw new Error("Private, loopback, and link-local IP addresses are blocked.");
    }

    return parsed;
}

/*
 * DOCU: Resolves the hostname and rejects targets that point to a restricted network
 * @param {URL} parsedUrl - URL from normalizeAndValidateUrl
 * @returns {Promise<{ resolvedIp: string; dnsMs: number }>} - First resolved public IP address and the DNS lookup time
 * @throws {Error} - Restricted range, DNS timeout, DNS failure or no records
 *
 */
export async function assertPublicTarget(
    parsedUrl: URL
): Promise<{ resolvedIp: string; dnsMs: number }> {
    const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");

    if (net.isIP(hostname) !== 0) {
        if (isBlockedIpAddress(hostname)) {
            throw new Error("Target IP resolves to a restricted network range.");
        }
        return { resolvedIp: hostname, dnsMs: 0 };
    }

    const dnsStart = performance.now();
    const lookupPromise = dns.lookup(hostname, { all: true, verbatim: true });
    const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("DNS resolution timed out.")), 3000)
    );

    let records: { address: string; family: number }[];
    try {
        records = await Promise.race([lookupPromise, timeoutPromise]);
    } catch (err) {
        const msg = err instanceof Error ? err.message : "DNS resolution failed.";
        throw new Error(msg.includes("timed out") ? msg : `Unable to resolve host ${hostname}.`);
    }

    const dnsMs = round1(performance.now() - dnsStart);

    if (!records || records.length === 0) {
        throw new Error(`No DNS records found for ${hostname}.`);
    }

    for (const record of records) {
        if (isBlockedIpAddress(record.address)) {
            throw new Error("Target resolves to a restricted private or loopback network.");
        }
    }

    return { resolvedIp: records[0].address, dnsMs };
}

/*
 * DOCU: Times a raw TCP connect and, for https targets, the TLS handshake on top of it
 * @param {URL} parsedUrl - Validated URL
 * @param {string} resolvedIp - Public IP address to connect to
 * @returns {Promise<{ tcpMs: number; tlsMs: number }>} - Phase times in milliseconds, zero for a phase that failed or timed out
 *
 */
function measureTcpAndTls(
    parsedUrl: URL,
    resolvedIp: string
): Promise<{ tcpMs: number; tlsMs: number }> {
    const port = Number(parsedUrl.port) || (parsedUrl.protocol === "https:" ? 443 : 80);
    const isTls = parsedUrl.protocol === "https:";
    const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "");

    return new Promise((resolve) => {
        let settled = false;
        const finish = (tcpMs: number, tlsMs: number) => {
            if (settled) return;
            settled = true;
            resolve({ tcpMs: round1(tcpMs), tlsMs: round1(tlsMs) });
        };

        const tcpStart = performance.now();
        const socket = net.createConnection({ host: resolvedIp, port });
        socket.setTimeout(3500);

        socket.once("error", () => {
            socket.destroy();
            finish(0, 0);
        });

        socket.once("timeout", () => {
            socket.destroy();
            finish(0, 0);
        });

        socket.once("connect", () => {
            const tcpMs = performance.now() - tcpStart;
            if (!isTls) {
                socket.destroy();
                finish(tcpMs, 0);
                return;
            }

            const tlsStart = performance.now();
            const tlsSocket = tls.connect({
                socket,
                servername: net.isIP(hostname) ? undefined : hostname,
                ALPNProtocols: ["http/1.1"],
            });
            tlsSocket.setTimeout(3500);

            tlsSocket.once("secureConnect", () => {
                const tlsMs = performance.now() - tlsStart;
                tlsSocket.destroy();
                finish(tcpMs, tlsMs);
            });

            tlsSocket.once("error", () => {
                tlsSocket.destroy();
                finish(tcpMs, 0);
            });

            tlsSocket.once("timeout", () => {
                tlsSocket.destroy();
                finish(tcpMs, 0);
            });
        });
    });
}

/*
 * DOCU: Returns a percentile using linear interpolation
 * @param {number[]} sortedValues - Values sorted ascending
 * @param {number} p - Percentile from 0 to 100
 * @returns {number} - Interpolated value, 0 for an empty list
 *
 */
export function percentile(sortedValues: number[], p: number): number {
    if (sortedValues.length === 0) return 0;
    if (sortedValues.length === 1) return sortedValues[0];

    const idx = (p / 100) * (sortedValues.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sortedValues[lo];

    const frac = idx - lo;
    return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * frac;
}

function round1(n: number): number {
    return Math.round(n * 10) / 10;
}

const MAX_DRAIN_BYTES = 256 * 1024;

/*
 * DOCU: Creates a keep-alive HTTP(S) agent pinned to one validated IP address, avoiding a second hostname resolution
 * @param {string} protocol - "http:" or "https:"
 * @param {string} resolvedIp - Public IP address returned by assertPublicTarget
 * @returns {http.Agent} - Agent bound to that IP, call destroy() on it after the probe
 *
 */
function createPinnedAgent(protocol: string, resolvedIp: string): http.Agent {
    const family = net.isIPv6(resolvedIp) ? 6 : 4;

    const lookup: net.LookupFunction = (_hostname, options, callback) => {
        if (options.all) {
            callback(null, [{ address: resolvedIp, family }]);
            return;
        }
        callback(null, resolvedIp, family);
    };

    const agentOptions = { keepAlive: true, maxSockets: 1, lookup };

    return protocol === "https:"
        ? new https.Agent(agentOptions)
        : new http.Agent(agentOptions);
}

/*
 * DOCU: Sends a pinned GET request and times response headers
 * @param {string} targetUrl - Validated URL
 * @param {http.Agent} agent - Agent from createPinnedAgent
 * @returns {Promise<{ ms: number; status: number; headers: Headers }>} - Time to first byte, HTTP status and response headers
 * @throws {Error} - Network failure or 8 second timeout
 *
 */
function requestPinned(
    targetUrl: string,
    agent: http.Agent
): Promise<{ ms: number; status: number; headers: Headers }> {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === "https:" ? https : http;

    return new Promise((resolve, reject) => {
        const start = performance.now();

        const req = transport.request(
            {
                protocol: parsed.protocol,
                hostname: parsed.hostname.replace(/^\[|\]$/g, ""),
                port: parsed.port || undefined,
                path: `${parsed.pathname}${parsed.search}`,
                method: "GET",
                agent,
                signal: AbortSignal.timeout(8000),
                headers: {
                    "User-Agent": "SubseaProbe/2.0",
                    Accept: "*/*",
                },
            },
            (res) => {
                const ms = round1(performance.now() - start);
                const status = res.statusCode ?? 0;

                const headers = new Headers();
                for (const [key, value] of Object.entries(res.headers)) {
                    if (Array.isArray(value)) headers.set(key, value.join(", "));
                    else if (typeof value === "string") headers.set(key, value);
                }

                let received = 0;
                let done = false;
                const finish = () => {
                    if (done) return;
                    done = true;
                    resolve({ ms, status, headers });
                };

                res.on("data", (chunk: Buffer) => {
                    received += chunk.length;
                    if (received > MAX_DRAIN_BYTES) res.destroy();
                });
                res.on("end", finish);
                res.on("close", finish);
                res.on("error", finish);
            }
        );

        req.on("error", reject);
        req.end();
    });
}

function extractSafeHeaders(headers: Headers): Record<string, string> {
    const safe: Record<string, string> = {};
    for (const key of SAFE_HEADER_ALLOWLIST) {
        const val = headers.get(key);
        if (val) {
            safe[key] = val.slice(0, 120);
        }
    }
    return safe;
}

type PinnedResponse = Awaited<ReturnType<typeof requestPinned>>;

/*
 * DOCU: Validates the target, runs 1 cold request and up to 5 warm requests, then computes stats
 * @param {string} rawUrl - URL or hostname typed by the user
 * @param {number} requestedSamples - Warm sample count, clamped from 1 to 5
 * @param {RequestHeaders} reqHeaders - Incoming request headers for origin detection
 * @returns {Promise<ProbeExecutionResult>} - Phase timings, samples, stats, resolved IP, origin and edge headers
 * @throws {Error} - Validation failure, restricted target or upstream failure
 *
 */
export async function executeLiveProbe(
    rawUrl: string,
    requestedSamples = 3,
    reqHeaders?: RequestHeaders
): Promise<ProbeExecutionResult> {
    const parsed = normalizeAndValidateUrl(rawUrl);
    const { resolvedIp, dnsMs } = await assertPublicTarget(parsed);
    const { tcpMs, tlsMs } = await measureTcpAndTls(parsed, resolvedIp);
    const samplesCount = Math.max(1, Math.min(5, Math.floor(Number(requestedSamples) || 3)));

    const targetUrl = parsed.toString();
    const agent = createPinnedAgent(parsed.protocol, resolvedIp);
    let cold: PinnedResponse;
    const warmResponses: PinnedResponse[] = [];

    try {
        cold = await requestPinned(targetUrl, agent);
        for (let i = 1; i <= samplesCount; i++) {
            warmResponses.push(await requestPinned(targetUrl, agent));
        }
    } finally {
        agent.destroy();
    }

    const samples: ProbeSampleResult[] = [
        {
            index: 0,
            kind: "cold",
            ms: cold.ms,
            status: cold.status,
        },
        ...warmResponses.map((warm, idx) => ({
            index: idx + 1,
            kind: "warm" as const,
            ms: warm.ms,
            status: warm.status,
        })),
    ];

    const lastResponse = warmResponses[warmResponses.length - 1] ?? cold;
    const latestHeaders = lastResponse.headers;
    const latestStatus = lastResponse.status;

    const warmTimings = samples
        .filter((s) => s.kind === "warm")
        .map((s) => s.ms)
        .sort((a, b) => a - b);

    const min = round1(warmTimings[0] ?? cold.ms);
    const max = round1(warmTimings[warmTimings.length - 1] ?? cold.ms);
    const avg = round1(
        warmTimings.reduce((acc, v) => acc + v, 0) / Math.max(1, warmTimings.length)
    );
    const p50 = round1(percentile(warmTimings, 50));
    const p95 = round1(percentile(warmTimings, 95));

    return {
        url: rawUrl.trim(),
        normalizedUrl: parsed.toString(),
        hostname: parsed.hostname,
        resolvedIp,
        probeOrigin: detectProbeOrigin(reqHeaders),
        timestamp: new Date().toISOString(),
        httpStatus: latestStatus,
        coldMs: cold.ms,
        phases: { dnsMs, tcpMs, tlsMs, ttfbMs: p50 },
        samples,
        stats: { min, avg, p50, p95, max },
        headers: extractSafeHeaders(latestHeaders),
    };
}

const DEFAULT_GLOBAL_COUNTRIES = ["US", "DE", "GB", "SG", "JP", "AU", "PH"];

interface GlobalpingMeasurementRaw {
    id: string;
    status: string;
    results?: Array<{
        probe?: {
            country?: string;
            city?: string;
            continent?: string;
            network?: string;
            asn?: number;
        };
        result?: {
            status?: string;
            resolvedAddress?: string;
            statusCode?: number;
            headers?: Record<string, string>;
            timings?: {
                total?: number;
                dns?: number;
                tcp?: number;
                tls?: number;
                firstByte?: number;
            };
        };
    }>;
}

/*
 * DOCU: Runs an HTTP measurement from several countries through the public Globalping API and returns one result per probe node
 * @param {string} rawUrl - URL or hostname typed by the user
 * @param {string[]} countries - Two letter country codes, up to 8, defaults to US, DE, GB, SG, JP and AU
 * @returns {Promise<GlobalProbeResult>} - Measurement id, target and per node timings
 * @throws {Error} - Validation failure, restricted target, Globalping error or a measurement that does not finish in time
 *
 */
export async function executeGlobalpingProbe(
    rawUrl: string,
    countries: string[] = DEFAULT_GLOBAL_COUNTRIES
): Promise<GlobalProbeResult> {
    const parsed = normalizeAndValidateUrl(rawUrl);
    await assertPublicTarget(parsed);

    const sanitizedCountries = countries
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c))
        .slice(0, 8);
    const targetCountries =
        sanitizedCountries.length > 0 ? sanitizedCountries : DEFAULT_GLOBAL_COUNTRIES;

    const requestPath = `${parsed.pathname || "/"}${parsed.search || ""}`;
    const port = Number(parsed.port) || (parsed.protocol === "https:" ? 443 : 80);

    const createRes = await fetch("https://api.globalping.io/v1/measurements", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": "SubseaTelemetry/2.0",
        },
        body: JSON.stringify({
            type: "http",
            target: parsed.hostname,
            locations: targetCountries.map((country) => ({ country })),
            measurementOptions: {
                protocol: parsed.protocol === "https:" ? "HTTPS" : "HTTP",
                port,
                request: {
                    method: "GET",
                    path: requestPath,
                    host: parsed.hostname,
                },
            },
        }),
        signal: AbortSignal.timeout(8000),
    });

    if (!createRes.ok) {
        const errText = await createRes.text().catch(() => "");
        throw new Error(
            `Globalping returned HTTP ${createRes.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`
        );
    }

    const created = (await createRes.json()) as { id?: string };
    if (!created.id) {
        throw new Error("Globalping did not return a measurement ID.");
    }

    let latest: GlobalpingMeasurementRaw | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
        await new Promise((r) => setTimeout(r, attempt === 0 ? 750 : 500));

        const pollRes = await fetch(
            `https://api.globalping.io/v1/measurements/${encodeURIComponent(created.id)}`,
            {
                headers: { Accept: "application/json" },
                signal: AbortSignal.timeout(6000),
            }
        );
        if (!pollRes.ok) continue;

        const data = (await pollRes.json()) as GlobalpingMeasurementRaw;
        latest = data;
        if (data.status === "finished") break;
    }

    if (!latest || !Array.isArray(latest.results)) {
        throw new Error("Globalping measurement timed out before returning node results.");
    }

    const probes: GlobalProbeNodeResult[] = latest.results.map((entry, idx) => {
        const probe = entry.probe ?? {};
        const res = entry.result ?? {};
        const timings = res.timings ?? {};
        const hdrs = res.headers ?? {};
        const cfRay = typeof hdrs["cf-ray"] === "string" ? hdrs["cf-ray"] : null;
        const vercelId = typeof hdrs["x-vercel-id"] === "string" ? hdrs["x-vercel-id"] : null;
        const popHeader =
            cfRay?.split("-").pop() ??
            vercelId?.split("::")[0]?.split("-")[0]?.toUpperCase() ??
            null;

        return {
            id: `${probe.country ?? "XX"}-${idx}`,
            country: probe.country ?? "XX",
            city: probe.city ?? "Unknown",
            continent: probe.continent ?? "",
            network: probe.network ?? "Unknown ISP",
            asn: probe.asn ?? 0,
            status: res.status === "finished" && (timings.total ?? 0) > 0 ? "finished" : "failed",
            statusCode: typeof res.statusCode === "number" ? res.statusCode : null,
            resolvedAddress: res.resolvedAddress ?? null,
            dnsMs: round1(timings.dns ?? 0),
            tcpMs: round1(timings.tcp ?? 0),
            tlsMs: round1(timings.tls ?? 0),
            ttfbMs: round1(timings.firstByte ?? 0),
            totalMs: round1(timings.total ?? 0),
            edgePop: popHeader,
        };
    });

    return {
        measurementId: latest.id,
        target: parsed.hostname,
        normalizedUrl: parsed.toString(),
        timestamp: new Date().toISOString(),
        probes,
    };
}