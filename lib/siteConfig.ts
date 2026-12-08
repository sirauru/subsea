export const SITE_URL = (process.env.SITE_URL ?? "https://subsea-net.vercel.app").replace(/\/$/, "");

export const SITE_NAME = "SUBSEA";

export const SITE_TITLE = "SUBSEA — Website Latency Test from Asia & Worldwide";

export const SITE_DESCRIPTION =
    "Test any website's DNS, TCP, TLS and TTFB from the Philippines, Singapore, Japan, Australia, the US and Europe, plus your own browser. Free latency benchmark.";

export const SITE_KEYWORDS = [
    "website latency test",
    "website speed test from Singapore",
    "website speed test Asia",
    "website speed test Philippines",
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