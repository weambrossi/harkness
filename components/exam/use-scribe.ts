"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Student speech-to-text through ElevenLabs realtime transcription.
 *
 * Why not the browser's Web Speech API: it is a Google service that only
 * Google Chrome ships. Arc, Brave, Yab and other Chromium browsers either
 * lack `webkitSpeechRecognition` or fail with a "network" error, so the mic
 * silently did nothing there.
 *
 * Here the mic is captured with getUserMedia, converted to 16 kHz 16-bit PCM
 * and streamed over a WebSocket straight to ElevenLabs, using a single-use
 * token from our server (the API key never reaches the browser). Partial
 * transcripts show live as `caption`; each finished phrase is passed to
 * `onUtterance`. Same interface as the old useSpeech hook.
 */

const WS_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
const RATE = 16_000;
const CHUNK_MS = 100;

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

type ServerMessage = { message_type: string; text?: string; error?: string };

export function useScribe(onUtterance: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);

  const wantRef = useRef(false); // student wants the mic on
  const pausedRef = useRef(false); // examiner speaking or answer being sent
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const bufRef = useRef<Float32Array[]>([]);
  const captionRef = useRef("");
  const lastHeardRef = useRef(0);
  const reconnectRef = useRef<() => Promise<void>>(async () => {});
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

  /** Close the transcription socket (the mic stays open while wanted). */
  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    bufRef.current = [];
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.close();
    }
  }, []);

  const openSocket = useCallback(async () => {
    if (wsRef.current || !wantRef.current || pausedRef.current) return;
    const placeholder = {} as WebSocket; // claim the slot while the token loads
    wsRef.current = placeholder;
    try {
      const res = await fetch("/api/stt/token", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (wsRef.current !== placeholder) return; // paused or stopped meanwhile
      if (!res.ok || !body.token) throw new Error(body.error ?? "Couldn't start the microphone.");
      const qs = new URLSearchParams({
        model_id: "scribe_v2_realtime",
        token: body.token,
        audio_format: "pcm_16000",
        commit_strategy: "vad",
        vad_silence_threshold_secs: "1.0",
      });
      if (navigator.language) qs.set("language_code", navigator.language.slice(0, 2));
      const ws = new WebSocket(`${WS_URL}?${qs}`);
      wsRef.current = ws;
      ws.onmessage = (e) => {
        if (pausedRef.current) return;
        const m = JSON.parse(String(e.data)) as ServerMessage;
        if (m.message_type === "partial_transcript") {
          const text = (m.text ?? "").trim();
          if (text && text !== captionRef.current) lastHeardRef.current = Date.now();
          setCap(text);
        } else if (m.message_type === "committed_transcript") {
          const text = (m.text ?? "").trim();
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
        if (wantRef.current && !pausedRef.current) setTimeout(() => void reconnectRef.current(), 300);
      };
    } catch (err) {
      if (wsRef.current === placeholder) wsRef.current = null;
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    reconnectRef.current = openSocket;
  }, [openSocket]);

  /** Open the mic and the audio pipeline (once per session). */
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
      let pending = 0;
      node.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const ws = wsRef.current;
        if (pausedRef.current || !ws || ws.readyState !== WebSocket.OPEN) return;
        bufRef.current.push(e.data);
        pending += e.data.length;
        if (pending < (ctx.sampleRate * CHUNK_MS) / 1000) return;
        const all = new Float32Array(pending);
        let o = 0;
        for (const b of bufRef.current) {
          all.set(b, o);
          o += b.length;
        }
        bufRef.current = [];
        pending = 0;
        ws.send(JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: toPcm16Base64(all, ctx.sampleRate), commit: false, sample_rate: RATE }));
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

  /** Stop listening while the examiner speaks; drop anything half-heard. */
  const pause = useCallback(() => {
    pausedRef.current = true;
    closeSocket();
    setCap("");
  }, [closeSocket]);

  const resume = useCallback(() => {
    pausedRef.current = false;
    if (wantRef.current) void openSocket();
  }, [openSocket]);

  /** Commit any half-heard phrase now (e.g. before sending). */
  const flush = useCallback(() => {
    const text = captionRef.current.trim();
    setCap("");
    if (text) cbRef.current(text);
  }, []);

  const lastHeard = useCallback(() => lastHeardRef.current, []);

  useEffect(() => () => stopMic(), [stopMic]);

  return { supported, on, toggle, setListening, flush, lastHeard, caption, error, pause, resume };
}
