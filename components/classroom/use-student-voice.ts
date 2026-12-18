"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendAlignment } from "@/lib/speech/alignment";

/** Reads a response ahead of time, so playing it later doesn't wait on the network. */
async function readAhead(request: Promise<Response>): Promise<Response> {
  const res = await request;
  if (!res.ok || !res.body) return res;
  const [now, later] = res.body.tee();
  void new Response(now).arrayBuffer().catch(() => {});
  return new Response(later, { status: res.status });
}

export type VoiceState = {
  questionId: string | null;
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

const IDLE: VoiceState = { questionId: null, active: false, speaking: false, startedAt: null, startTimes: [], failed: false };

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Plays a student's question through our server's ElevenLabs stream (never
 * ElevenLabs directly). Streams with MediaSource when the browser supports
 * MP3 there; otherwise plays once the audio has fully arrived.
 */
export function useStudentVoice(sessionId: string, hooks: { onStart?: () => void; onEnd?: () => void }) {
  const [voice, setVoice] = useState<VoiceState>(IDLE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hooksRef = useRef(hooks);
  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  /** Speech fetched while a hand is up, by question. */
  const readyRef = useRef(new Map<string, { abort: AbortController; res: Promise<Response> }>());

  /** Gets these questions' speech ready, and drops any other that was waiting. */
  const prepare = useCallback(
    (questionIds: string[]) => {
      const ready = readyRef.current;
      for (const [id, r] of ready) {
        if (questionIds.includes(id)) continue;
        r.abort.abort();
        ready.delete(id);
      }
      for (const id of questionIds) {
        if (ready.has(id)) continue;
        const abort = new AbortController();
        const res = readAhead(fetch(`/api/sessions/${sessionId}/questions/${id}/speech`, { signal: abort.signal }));
        res.catch(() => {});
        ready.set(id, { abort, res });
      }
    },
    [sessionId],
  );

  /** Silences playback without telling anyone; `stop` is the public version. */
  const cancel = useCallback(() => {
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

  /** Cuts the student off. Fires `onEnd` if they were talking, so the mic comes back on. */
  const stop = useCallback(() => {
    const wasActive = abortRef.current !== null;
    cancel();
    if (wasActive) hooksRef.current.onEnd?.();
  }, [cancel]);

  const speak = useCallback(
    async (questionId: string) => {
      cancel();
      const ready = readyRef.current.get(questionId);
      readyRef.current.delete(questionId);
      const controller = ready?.abort ?? new AbortController();
      abortRef.current = controller;
      setVoice({ ...IDLE, questionId, active: true });
      hooksRef.current.onStart?.();

      const finish = (failed: boolean) => {
        if (abortRef.current !== controller) return;
        abortRef.current = null;
        setVoice((v) => ({ ...v, active: false, speaking: false, failed: v.failed || failed }));
        hooksRef.current.onEnd?.();
      };

      try {
        const res = await (ready?.res ?? fetch(`/api/sessions/${sessionId}/questions/${questionId}/speech`, { signal: controller.signal }));
        if (res.status !== 200 || !res.body) return finish(true);

        const audio = new Audio();
        audioRef.current = audio;
        audio.onplaying = () =>
          setVoice((v) => (v.questionId === questionId ? { ...v, speaking: true, startedAt: Date.now() - audio.currentTime * 1000 } : v));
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
              setVoice((v) => (v.questionId === questionId ? { ...v, startTimes } : v));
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
    [sessionId, cancel],
  );

  useEffect(
    () => () => {
      cancel();
      prepare([]);
    },
    [cancel, prepare],
  );

  return { voice, prepare, speak, stop };
}
