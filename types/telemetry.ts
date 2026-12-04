export type TimeframeKey = "24H" | "7D" | "30D";
export type LeaderboardFilterKey = "all" | "fast" | "sea" | "global";

export interface ProbeSample {
    index: number;
    kind: "cold" | "warm";
    ms: number;
    status: number;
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

export interface BenchmarkTargetMeta {
    id: string;
    name: string;
    shortName: string;
    provider: string;
    region: string;
    regionCode: string;
    regionGroup: "sea" | "global";
    endpoint: string;
    routePath: string;
    subseaCable: string;
    monthlyCostUsd: number;
    costTierLabel: string;
    color: string;
    dnsBaselineMs: number;
    tlsBaselineMs: number;
}

export interface BenchmarkRunSample {
    id: string;
    p50: number;
    p95: number;
    avg: number;
    min: number;
    dnsMs: number;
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
    regionGroup: "sea" | "global";
    endpoint: string;
    routePath: string;
    subseaCable: string;
    monthlyCostUsd: number;
    costTierLabel: string;
    costSpeedScore: number;
    color: string;
    p50: number;
    p95: number;
    avg: number;
    min: number;
    dnsMs: number;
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

export type IspCarrierId = "pldt" | "globe" | "converge" | "dito";
export type PhCityId = "manila" | "cebu" | "davao";
export type SubseaCableFaultId = "nominal" | "aag" | "sjc" | "seamewe";