export const SITE_URL = (process.env.SITE_URL ?? "https://subsea-net.vercel.app").replace(/\/$/, "");

export const SITE_NAME = "SUBSEA";

export const SITE_TITLE = "SUBSEA — Cloud & Edge Latency Benchmark";

export const SITE_DESCRIPTION =
    "Live latency benchmark for cloud and edge routes. Measure real DNS, TCP, TLS and HTTP TTFB from a server, your browser and 6 global cities.";

export const SITE_KEYWORDS = [
    "latency benchmark",
    "edge latency",
    "cloud region latency",
    "TTFB test",
    "DNS TCP TLS timing",
    "CDN performance",
    "AWS region latency",
    "Cloudflare latency",
    "Vercel edge latency",
    "Globalping",
];

export const OG_IMAGE = {
    url: "/og-image.webp",
    width: 1200,
    height: 630,
    alt: "SUBSEA dashboard hero showing global cloud and edge latency topology",
};