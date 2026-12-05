"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { bind, play, setEnabled, setVolume, unlock } from "cuelume";

export type TelemetryCueName =
    | "tap"
    | "select"
    | "type"
    | "success"
    | "error"
    | "ready"
    | "loading";

interface AudioFeedbackContextValue {
    muted: boolean;
    toggleMuted: () => void;
    playCue: (cue: TelemetryCueName, emphasis?: "normal" | "strong") => void;
}

const AudioFeedbackContext = createContext<AudioFeedbackContextValue>({
    muted: false,
    toggleMuted: () => {},
    playCue: () => {},
});

const STORAGE_KEY = "manila-edge-audio-muted";

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

function createAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
        return new AudioCtx();
    } catch {
        return null;
    }
}

/*
 * DOCU: Plays a short synthesized tone for a cue using the Web Audio API
 * @param {TelemetryCueName} cue - Cue to play
 * @param {AudioContext} ctx - Active audio context
 *
 */
function playFallbackSynth(cue: TelemetryCueName, ctx: AudioContext) {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.connect(ctx.destination);

    if (cue === "tap" || cue === "select" || cue === "type") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = cue === "type" ? "triangle" : "sine";
        const baseFreq = cue === "type" ? 720 : cue === "select" ? 980 : 840;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.032);
        gain.gain.setValueAtTime(cue === "type" ? 0.025 : 0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.04);
        return;
    }

    if (cue === "success" || cue === "ready") {
        const freqs = cue === "success" ? [523.25, 659.25, 783.99] : [440, 587.33];
        freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            const t = now + idx * 0.045;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.linearRampToValueAtTime(0.045, t + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
            osc.connect(gain);
            gain.connect(master);
            osc.start(t);
            osc.stop(t + 0.24);
        });
        return;
    }

    if (cue === "error") {
        [220, 185].forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            const t = now + idx * 0.06;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.045, t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
            osc.connect(gain);
            gain.connect(master);
            osc.start(t);
            osc.stop(t + 0.18);
        });
        return;
    }

    if (cue === "loading") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.linearRampToValueAtTime(420, now + 0.18);
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.22);
    }
}

export function AudioFeedbackProvider({ children }: { children: ReactNode }) {
    const [muted, setMuted] = useState(false);
    const fallbackCtxRef = useRef<AudioContext | null>(null);

    useEffect(() => {
        try {
            if (localStorage.getItem(STORAGE_KEY) === "true") {
                setMuted(true);
            }
        } catch {}
    }, []);

    useEffect(() => {
        let unbind: (() => void) | undefined;

        try {
            setVolume(0.55);
            unbind = bind(document);
        } catch {}

        const handleFirstPointer = () => {
            try {
                unlock();
            } catch {}

            if (!fallbackCtxRef.current) {
                fallbackCtxRef.current = createAudioContext();
            }
            if (fallbackCtxRef.current?.state === "suspended") {
                fallbackCtxRef.current.resume().catch(() => {});
            }
        };

        window.addEventListener("pointerdown", handleFirstPointer, { once: true });
        window.addEventListener("keydown", handleFirstPointer, { once: true });

        return () => {
            unbind?.();
            window.removeEventListener("pointerdown", handleFirstPointer);
            window.removeEventListener("keydown", handleFirstPointer);
        };
    }, []);

    useEffect(() => {
        try {
            setEnabled(!muted);
        } catch {}
    }, [muted]);

    const playCue = useCallback(
        (cue: TelemetryCueName, emphasis: "normal" | "strong" = "normal") => {
            if (muted) return;

            try {
                unlock();
                play(cue, { emphasis });
            } catch {
                try {
                    if (!fallbackCtxRef.current) {
                        fallbackCtxRef.current = createAudioContext();
                    }
                    if (fallbackCtxRef.current) {
                        if (fallbackCtxRef.current.state === "suspended") {
                            fallbackCtxRef.current.resume().catch(() => {});
                        }
                        playFallbackSynth(cue, fallbackCtxRef.current);
                    }
                } catch {}
            }
        },
        [muted]
    );

    const toggleMuted = useCallback(() => {
        const next = !muted;
        setMuted(next);

        try {
            localStorage.setItem(STORAGE_KEY, String(next));
        } catch {}

        if (!next) {
            try {
                setEnabled(true);
                unlock();
                play("ready");
            } catch {}
        }
    }, [muted]);

    const value = useMemo(
        () => ({ muted, toggleMuted, playCue }),
        [muted, toggleMuted, playCue]
    );

    return <AudioFeedbackContext.Provider value={value}>{children}</AudioFeedbackContext.Provider>;
}

export function useAudioFeedback() {
    return useContext(AudioFeedbackContext);
}