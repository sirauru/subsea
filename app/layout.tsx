import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
    title: "SUBSEA — SEA Latency & Cloud Edge Tracker",
    description:
        "Precision real-world latency, submarine cable routing, Philippine ISP benchmarking, and Cost vs Speed telemetry across Southeast Asia.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" data-theme="dark">
            <body>{children}</body>
        </html>
    );
}