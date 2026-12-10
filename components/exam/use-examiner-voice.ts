"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendAlignment } from "@/lib/speech/alignment";

export type VoiceState = {
  turnId: string | null;
  /** True from request until audio finishes. */
  active: boolean;
  /** Audio is audible now. */
  speaking: boolean;
  /** When playback started (ms epoch), for typing in sync. */
  startedAt: number | null;
  startTimes: number[];
  /** The voice failed or is unavailable; fall back to text typing. */
  failed: boolean;
};

const IDLE: VoiceState = { turnId: null, active: false, speaking: false, startedAt: null, startTimes: [], failed: false };

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Best-sounding installed browser voice (Siri/"Natural"/"Premium" voices beat the defaults). */
function pickBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const lang = (navigator.language || "en-US").slice(0, 2);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(lang));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (/samantha|ava|allison|daniel|karen/i.test(v.name) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}

export const browserVoiceSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/**
 * Plays an examiner turn through our server's ElevenLabs stream (never
 * ElevenLabs directly). Streams with MediaSource when the browser supports
 * MP3 there; otherwise plays once the audio has fully arrived.
 */
export function useExaminerVoice(examId: string, hooks: { onStart?: () => void; onEnd?: () => void }) {
  const [voice, setVoice] = useState<VoiceState>(IDLE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Loudness of the playing voice, for the avatar's jaw.
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelBuf = useRef<Float32Array<ArrayBuffer> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hooksRef = useRef(hooks);
  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  const stop = useCallback(() => {
    if (browserVoiceSupported()) speechSynthesis.cancel();
    abortRef.current?.abort();
    abortRef.current = null;
    const a = audioRef.current;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    audioRef.current = null;
    setVoice((v) => (v.active ? { ...v, active: false, speaking: false } : v));
  }, []);

  /**
   * Route an audio element through an analyser so `level()` can read its
   * loudness. Only when the audio context is running: a suspended one
   * (no user gesture yet) would silence the element.
   */
  const tapLevel = useCallback(async (audio: HTMLAudioElement) => {
    try {
      const ctx = (ctxRef.current ??= new AudioContext());
      if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 150))]);
      if (ctx.state !== "running") return;
      if (!analyserRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        levelBuf.current = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      }
      ctx.createMediaElementSource(audio).connect(analyserRef.current);
    } catch {
      // No analyser: the avatar falls back to flapping while speaking.
    }
  }, []);

  const speak = useCallback(
    async (turnId: string, text?: string) => {
      stop();
      const controller = new AbortController();
      abortRef.current = controller;
      setVoice({ ...IDLE, turnId, active: true });
      hooksRef.current.onStart?.();

      const finish = (failed: boolean) => {
        if (abortRef.current !== controller) return;
        abortRef.current = null;
        setVoice((v) => ({ ...v, active: false, speaking: false, failed: v.failed || failed }));
        hooksRef.current.onEnd?.();
      };

      try {
        const res = await fetch(`/api/exams/${examId}/turns/${turnId}/speech`, { signal: controller.signal });
        if (res.status !== 200 || !res.body) {
          // No ElevenLabs voice configured: fall back to the browser's own voice.
          if (!text || !browserVoiceSupported()) return finish(true);
          const u = new SpeechSynthesisUtterance(text);
          const v = pickBrowserVoice();
          if (v) u.voice = v;
          u.rate = 1.02;
          u.onstart = () => setVoice((s) => (s.turnId === turnId ? { ...s, speaking: true, startedAt: Date.now() } : s));
          u.onend = () => finish(false);
          u.onerror = (e) => finish(e.error !== "interrupted" && e.error !== "canceled");
          controller.signal.addEventListener("abort", () => speechSynthesis.cancel());
          speechSynthesis.cancel();
          speechSynthesis.speak(u);
          return;
        }

        const audio = new Audio();
        audioRef.current = audio;
        await tapLevel(audio);
        audio.onplaying = () =>
          setVoice((v) => (v.turnId === turnId ? { ...v, speaking: true, startedAt: Date.now() - audio.currentTime * 1000 } : v));
        audio.onended = () => finish(false);
        audio.onerror = () => finish(true);

        const canStream = typeof MediaSource !== "undefined" && MediaSource.isTypeSupported("audio/mpeg");
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let align = { startTimes: [] as number[], lastEnd: 0 };

        let sourceBuffer: SourceBuffer | null = null;
        let mediaSource: MediaSource | null = null;
        const queue: Uint8Array<ArrayBuffer>[] = [];
        let streamDone = false;
        const pump = () => {
          if (!sourceBuffer || sourceBuffer.updating) return;
          const next = queue.shift();
          if (next) sourceBuffer.appendBuffer(next);
          else if (streamDone && mediaSource?.readyState === "open") mediaSource.endOfStream();
        };
        if (canStream) {
          mediaSource = new MediaSource();
          audio.src = URL.createObjectURL(mediaSource);
          await new Promise<void>((resolve) => mediaSource!.addEventListener("sourceopen", () => resolve(), { once: true }));
          sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
          sourceBuffer.addEventListener("updateend", pump);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let started = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (value) buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            const msg = JSON.parse(line) as { audio?: string; alignment?: { characters: string[]; startTimes: number[]; endTimes: number[] } | null; error?: string };
            if (msg.error) throw new Error(msg.error);
            if (msg.audio) {
              const bytes = b64ToBytes(msg.audio);
              if (canStream) {
                queue.push(bytes);
                pump();
                if (!started) {
                  started = true;
                  audio.play().catch(() => finish(true));
                }
              } else chunks.push(bytes);
            }
            if (msg.alignment) {
              align = appendAlignment(align, msg.alignment);
              const startTimes = align.startTimes;
              setVoice((v) => (v.turnId === turnId ? { ...v, startTimes } : v));
            }
          }
          if (done) break;
        }
        streamDone = true;
        if (canStream) pump();
        else {
          audio.src = URL.createObjectURL(new Blob(chunks, { type: "audio/mpeg" }));
          await audio.play();
        }
      } catch (error) {
        if ((error as Error).name !== "AbortError") finish(true);
      }
    },
    [examId, stop, tapLevel],
  );

  // Chrome loads its voice list lazily; ask early so the first turn gets a good one.
  useEffect(() => {
    if (!browserVoiceSupported()) return;
    speechSynthesis.getVoices();
    const warm = () => speechSynthesis.getVoices();
    speechSynthesis.addEventListener("voiceschanged", warm);
    return () => speechSynthesis.removeEventListener("voiceschanged", warm);
  }, []);

  useEffect(() => () => stop(), [stop]);

  /** 0..1 loudness of the examiner's voice right now, or null if unknown. */
  const level = useCallback((): number | null => {
    const a = analyserRef.current;
    const buf = levelBuf.current;
    if (!a || !buf || !audioRef.current) return null;
    a.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.min(1, Math.sqrt(sum / buf.length) * 5);
  }, []);

  return { voice, speak, stop, level };
}
