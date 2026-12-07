"use client";

import type { ReactNode } from "react";
import {
    DataThemeProvider,
    IconProvider,
    ThemeProvider,
    ToastProvider,
} from "@once-ui-system/core";
import { LayoutProvider } from "@once-ui-system/core/next";
import {
    Activity,
    Gauge,
    Globe,
    Radio,
    Server,
    ShieldCheck,
    Terminal,
    Zap,
} from "lucide-react";
import { onceUiDataStyle, onceUiStyle } from "@/lib/onceUiConfig";
import { AudioFeedbackProvider } from "./AudioFeedbackProvider";

declare module "@once-ui-system/core" {
    interface IconLibraryOverrides {
        activity: true;
        gauge: true;
        radio: true;
        shieldCheck: true;
        serverNode: true;
        edgeGlobe: true;
        probeBolt: true;
        consoleTerm: true;
    }
}

const customIcons = {
    activity: Activity,
    gauge: Gauge,
    radio: Radio,
    shieldCheck: ShieldCheck,
    serverNode: Server,
    edgeGlobe: Globe,
    probeBolt: Zap,
    consoleTerm: Terminal,
};

export function Providers({ children }: { children: ReactNode }) {
    return (
        <LayoutProvider>
            <ThemeProvider {...onceUiStyle} persistence="none">
                <DataThemeProvider {...onceUiDataStyle}>
                    <ToastProvider>
                        <IconProvider icons={customIcons}>
                            <AudioFeedbackProvider>{children}</AudioFeedbackProvider>
                        </IconProvider>
                    </ToastProvider>
                </DataThemeProvider>
            </ThemeProvider>
        </LayoutProvider>
    );
}