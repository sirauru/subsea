import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const geistSans = Geist({
    subsets: ["latin"],
    variable: "--font-geist-sans",
    display: "swap",
});

const geistMono = Geist_Mono({
    subsets: ["latin"],
    variable: "--font-geist-mono",
    display: "swap",
});

export const metadata: Metadata = {
    title: "SUBSEA — SEA Latency & Cloud Edge Tracker",
    description:
        "Precision real-world latency, submarine cable routing, Philippine ISP benchmarking, and Cost vs Speed telemetry across Southeast Asia.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html
            lang="en"
            className={`${geistSans.variable} ${geistMono.variable}`}
            data-theme="dark"
            data-neutral="slate"
            data-brand="cyan"
            data-accent="blue"
            data-solid="color"
            data-solid-style="flat"
            data-border="conservative"
            data-surface="filled"
            data-viz-style="categorical"
            data-density="compact"
            suppressHydrationWarning
        >
            <body>
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}