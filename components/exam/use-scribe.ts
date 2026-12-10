"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SPEECH_KEYTERMS } from "@/lib/course/syllabus";

/**
 * Student speech-to-text through ElevenLabs realtime transcription.
 *
 * Why not the browser's Web Speech API: it is a Google service that only
 * Google Chrome ships. Arc, Brave, Yab and other Chromium browsers either
 * lack `webkitSpeechRecognition` or fail with a "network" error.
 *
 * The mic is captured with getUserMedia (with echo cancellation), converted
 * to 16 kHz 16-bit PCM and streamed over a WebSocket straight to ElevenLabs,
 * with a single-use token from our server (the API key never reaches the
 * browser). Voice-agent details:
 * - `scribe_v3_live` sends partial words every ~200-400 ms (smooth captions)
 *   and a turn-end probability the room uses to answer sooner.
 * - Course names are passed as keyterms so they're spelled right.
 * - Audio captured while a connection is opening is buffered and sent once it
 *   opens, so the first words aren't lost.
 * - While the examiner speaks the mic is "ducked": still listening, but only
 *   to notice the student talking over him (barge-in), never to transcribe
 *   his own voice into the answer.
 */

const WS_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
const RATE = 16_000;
const CHUNK_MS = 100;
/** Most audio kept while a connection opens (10 s at 100 ms chunks). */
const MAX_BUFFERED_CHUNKS = 100;

/** Copies mic samples off the audio thread. */
const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("pcm-tap", Tap);`;

/** Linear resample to 16 kHz, then 16-bit little-endian PCM, base64. */
function toPcm16Base64(samples: Float32Array, fromRate: number): string {
  const ratio = fromRate / RATE;
  const out = new Int16Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio;
    const j = Math.floor(pos);
    const a = samples[j] ?? 0;
    const b = samples[j + 1] ?? a;
    const s = Math.max(-1, Math.min(1, a + (b - a) * (pos - j)));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(out.buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

type ServerMessage = { message_type: string; text?: string; error?: string; turn_probability?: number };

/** While ducked: decide whether heard text is really the student (not echo), and what to do if so. */
export type BargeIn = { isStudent: (heard: string) => boolean; onBargeIn: () => void };

async function fetchToken(): Promise<string> {
  const res = await fetch("/api/stt/token", { method: "POST" });
  const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !body.token) throw new Error(body.error ?? "Couldn't start the microphone.");
  return body.token;
}

export function useScribe(onUtterance: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wantRef = useRef(false); // student wants the mic on
  const pausedRef = useRef(false); // fully paused (answer being sent)
  const duckRef = useRef<BargeIn | null>(null); // examiner speaking: listen only for barge-in
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const openingRef = useRef(false);
  const queueRef = useRef<string[]>([]); // base64 chunks waiting for a socket
  const nextTokenRef = useRef<Promise<string> | null>(null);
  const captionRef = useRef("");
  const lastHeardRef = useRef(0);
  const turnProbRef = useRef(0);
  const reconnectRef = useRef<() => void>(() => {});
  const cbRef = useRef(onUtterance);
  useEffect(() => {
    cbRef.current = onUtterance;
  }, [onUtterance]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection needs the browser
    setSupported(typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined" && "WebSocket" in window);
  }, []);

  const setCap = (text: string) => {
    captionRef.current = text;
    setCaption(text);
  };

  /** Prefetch the next single-use token so reconnecting is just a socket open. */
  const prefetchToken = () => {
    nextTokenRef.current ??= fetchToken().catch((e) => {
      nextTokenRef.current = null;
      throw e;
    });
  };

  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.close();
    }
  }, []);

  const send = (ws: WebSocket, audio: string) =>
    ws.send(JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: audio, commit: false, sample_rate: RATE }));

  const openSocket = useCallback(async () => {
    if (wsRef.current || openingRef.current || !wantRef.current || pausedRef.current) return;
    openingRef.current = true;
    try {
      prefetchToken();
      const tokenPromise = nextTokenRef.current!;
      nextTokenRef.current = null;
      const token = await tokenPromise;
      if (!wantRef.current || pausedRef.current) return;
      const qs = new URLSearchParams({
        model_id: "scribe_v3_live",
        token,
        audio_format: "pcm_16000",
        commit_strategy: "vad",
        vad_silence_threshold_secs: "1.0",
      });
      if (navigator.language) qs.set("language_code", navigator.language.slice(0, 2));
      for (const k of SPEECH_KEYTERMS) qs.append("keyterms", k);
      const ws = new WebSocket(`${WS_URL}?${qs}`);
      wsRef.current = ws;
      ws.onopen = () => {
        // Send what was said while we were connecting.
        for (const chunk of queueRef.current) send(ws, chunk);
        queueRef.current = [];
        prefetchToken(); // ready for the next reconnect
      };
      ws.onmessage = (e) => {
        if (pausedRef.current) return;
        const m = JSON.parse(String(e.data)) as ServerMessage;
        const text = (m.text ?? "").trim();
        const duck = duckRef.current;
        if (duck) {
          // Examiner speaking: only listen for the student talking over him.
          if ((m.message_type === "partial_transcript" || m.message_type === "committed_transcript") && text && duck.isStudent(text)) {
            duckRef.current = null;
            lastHeardRef.current = Date.now();
            setCap(text);
            duck.onBargeIn();
          }
          return;
        }
        if (m.message_type === "partial_transcript") {
          if (text && text !== captionRef.current) lastHeardRef.current = Date.now();
          if (typeof m.turn_probability === "number") turnProbRef.current = m.turn_probability;
          setCap(text);
        } else if (m.message_type === "committed_transcript") {
          setCap("");
          if (text) {
            lastHeardRef.current = Date.now();
            cbRef.current(text);
          }
        } else if (m.message_type === "auth_error" || m.message_type === "quota_exceeded" || m.message_type === "unaccepted_terms") {
          setError(m.message_type === "quota_exceeded" ? "The voice transcription quota is used up. Type your answer instead." : "Voice transcription isn't available right now. Type your answer instead.");
          wantRef.current = false;
          setOn(false);
        }
      };
      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        // Sessions end after 15 minutes or on network trouble: reconnect while wanted.
        if (wantRef.current && !pausedRef.current) setTimeout(() => reconnectRef.current(), 300);
      };
    } catch (err) {
      setError((err as Error).message);
    } finally {
      openingRef.current = false;
    }
  }, []);

  useEffect(() => {
    reconnectRef.current = () => void openSocket();
  }, [openSocket]);

  /** Open the mic and the audio pipeline (once while wanted). */
  const startMic = useCallback(async () => {
    if (streamRef.current) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, "pcm-tap");
      ctx.createMediaStreamSource(stream).connect(node);
      let parts: Float32Array[] = [];
      let pending = 0;
      node.port.onmessage = (e: MessageEvent<Float32Array>) => {
        if (pausedRef.current || !wantRef.current) {
          parts = [];
          pending = 0;
          return;
        }
        parts.push(e.data);
        pending += e.data.length;
        if (pending < (ctx.sampleRate * CHUNK_MS) / 1000) return;
        const all = new Float32Array(pending);
        let o = 0;
        for (const b of parts) {
          all.set(b, o);
          o += b.length;
        }
        parts = [];
        pending = 0;
        const chunk = toPcm16Base64(all, ctx.sampleRate);
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) send(ws, chunk);
        else {
          // Connecting: keep it and send on open.
          queueRef.current.push(chunk);
          if (queueRef.current.length > MAX_BUFFERED_CHUNKS) queueRef.current.shift();
        }
      };
      streamRef.current = stream;
      ctxRef.current = ctx;
      return true;
    } catch (err) {
      const name = (err as Error).name;
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow it in your browser's site settings (the icon left of the address), or type instead."
          : name === "NotFoundError"
            ? "No microphone found. Plug one in, or type instead."
            : `Couldn't open the microphone (${name}).`,
      );
      return false;
    }
  }, []);

  const stopMic = useCallback(() => {
    closeSocket();
    queueRef.current = [];
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close();
    ctxRef.current = null;
  }, [closeSocket]);

  const toggle = useCallback(() => {
    if (wantRef.current) {
      wantRef.current = false;
      setOn(false);
      stopMic();
      setCap("");
      return;
    }
    setError(null);
    wantRef.current = true;
    setOn(true);
    void startMic().then((ok) => {
      if (!ok) {
        wantRef.current = false;
        setOn(false);
        return;
      }
      void ctxRef.current?.resume();
      void openSocket();
    });
  }, [openSocket, startMic, stopMic]);

  /** Turn listening on or off (idempotent, unlike toggle). */
  const setListening = useCallback(
    (want: boolean) => {
      if (want !== wantRef.current) toggle();
    },
    [toggle],
  );

  /** Stop listening entirely (e.g. while an answer is sent); drop anything half-heard. */
  const pause = useCallback(() => {
    pausedRef.current = true;
    duckRef.current = null;
    closeSocket();
    queueRef.current = [];
    setCap("");
  }, [closeSocket]);

  /** The examiner is speaking: keep listening, but only for the student talking over him. */
  const duck = useCallback(
    (bargeIn: BargeIn) => {
      pausedRef.current = false;
      duckRef.current = bargeIn;
      setCap("");
      if (wantRef.current) void openSocket();
    },
    [openSocket],
  );

  /** Back to normal listening. After ducking, start a fresh segment so no echo of the examiner leaks into the answer. */
  const resume = useCallback(() => {
    const wasDucked = duckRef.current != null;
    duckRef.current = null;
    pausedRef.current = false;
    if (wasDucked) {
      closeSocket();
      queueRef.current = [];
    }
    if (wantRef.current) void openSocket();
  }, [closeSocket, openSocket]);

  /** Commit any half-heard phrase now (e.g. before sending). */
  const flush = useCallback(() => {
    const text = captionRef.current.trim();
    setCap("");
    if (text) cbRef.current(text);
  }, []);

  const lastHeard = useCallback(() => lastHeardRef.current, []);
  /** How sure the model is that the student has finished their turn (0..1), from the latest partial. */
  const turnProbability = useCallback(() => turnProbRef.current, []);

  useEffect(() => () => stopMic(), [stopMic]);

  return { supported, on, toggle, setListening, flush, lastHeard, turnProbability, caption, error, pause, duck, resume };
}
