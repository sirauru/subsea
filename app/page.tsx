"use client";

import { HeroSection } from "@/components/HeroSection";
import { ProbeCommandBar } from "@/components/ProbeCommandBar";

export default function Page() {
    return (
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
            <div className="flex flex-col gap-6 md:gap-10">
                <HeroSection leaderboard={[]} onStartProbe={() => {}} />
                <ProbeCommandBar />
            </div>
        </main>
    );
}