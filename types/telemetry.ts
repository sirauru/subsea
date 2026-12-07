export type TimeframeKey = "24H" | "7D" | "30D";
export type LeaderboardFilterKey = "all" | "fast" | "apac" | "west";

export interface ProbeSample {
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

export interface ProbeResponse {
    url: string;
    normalizedUrl: string;
    hostname: string;
    resolvedIp: string;
    probeOrigin: string;
    timestamp: string;
    httpStatus: number;
    coldMs: number;
    phases: ProbePhaseTimings;
    samples: ProbeSample[];
    stats: {
        min: number;
        avg: number;
        p50: number;
        p95: number;
        max: number;
    };
    headers: Record<string, string>;
}

export interface BrowserProbeSample {
    index: number;
    kind: "cold" | "warm";
    ms: number;
    resourceEntryDurationMs: number | null;
}

export interface BrowserProbeResult {
    url: string;
    testedAt: string;
    ok: boolean;
    error?: string;
    coldMs: number;
    samples: BrowserProbeSample[];
    stats: {
        min: number;
        avg: number;
        p50: number;
        p95: number;
        max: number;
    };
    ttfbMs: number | null;
    sourceLabel: string;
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

export interface GlobalProbeResponse {
    measurementId: string;
    target: string;
    normalizedUrl: string;
    timestamp: string;
    probes: GlobalProbeNodeResult[];
}

export interface BenchmarkTargetMeta {
    id: string;
    name: string;
    shortName: string;
    provider: string;
    region: string;
    regionCode: string;
    regionGroup: "apac" | "west" | "anycast";
    endpoint: string;
    routePath: string;
    networkType: string;
    color: string;
}

export interface BenchmarkRunSample {
    id: string;
    p50: number;
    p95: number;
    avg: number;
    min: number;
    dnsMs: number;
    tcpMs: number;
    tlsMs: number;
    ttfbMs: number;
    ok: boolean;
}

export interface BenchmarkRunRecord {
    timestamp: string;
    probeOrigin: string;
    results: Record<string, BenchmarkRunSample>;
}

export interface BenchmarksDataset {
    version: number;
    origin: string;
    budgetMs: number;
    updatedAt: string;
    targets: BenchmarkTargetMeta[];
    runs: BenchmarkRunRecord[];
}

export interface LeaderboardRow {
    id: string;
    name: string;
    shortName: string;
    provider: string;
    region: string;
    regionCode: string;
    regionGroup: "apac" | "west" | "anycast";
    endpoint: string;
    routePath: string;
    networkType: string;
    color: string;
    p50: number;
    p95: number;
    avg: number;
    min: number;
    dnsMs: number;
    tcpMs: number;
    tlsMs: number;
    ttfbMs: number;
    uptimePct: number;
    trend: number[];
    statusLabel: string;
    tone: "success" | "warning" | "danger";
}

export interface RecentUserProbe {
    url: string;
    hostname: string;
    p50: number;
    p95: number;
    samplesCount: number;
    testedAt: string;
}