"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createVad } from "@/lib/speech/vad";
import { TUNING } from "@/lib/session/tuning";

export type MicStatus = "off" | "starting" | "listening" | "hearing" | "transcribing" | "paused";

const PREF_KEY = "harkness-mic";
/** Silence kept before speech; older silent audio is thrown away. */
const MAX_IDLE_RECORDING_MS = 6_000;
const FRAME_MS = 40;
/** The recorder hands over audio this often, so a caption can be made mid-sentence. */
const CHUNK_MS = 200;

/** Silence after which a sentence is probably over; well before the pause that ends it. */
const SETTLE_MS = 400;

type Recording = {
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  /** A transcript started when the Teacher went quiet; null if they carried on. */
  early: Promise<string | null> | null;
  /** When the audio behind the caption on screen was taken. */
  captionedAt: number;
};

function pickMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
}

/**
 * Teacher speech-to-text: the mic is recorded in the browser, cut into
 * utterances at each pause (lib/speech/vad.ts), and each utterance is sent to
 * our server, which transcribes it with Whisper. Utterances are delivered in
 * the order they were spoken. While the Teacher is still talking, the recording
 * so far is transcribed every second or so as a live caption (`interim`), which
 * the finished utterance then replaces. `pause()` stops listening while a student
 * speaks, so their voice isn't transcribed as the Teacher's.
 */
export function useSpeech(sessionId: string, onUtterance: (text: string) => void, onCaption?: (text: string, settling: boolean) => void) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState<MicStatus>("off");
  const [error, setError] = useState<string | null>(null);
  /** What the Teacher is saying right now, before the utterance is finished. */
  const [caption, setCaption] = useState<{ rec: Recording; text: string } | null>(null);
  const captionJob = useRef<{ abort: AbortController | null; lastAt: number }>({ abort: null, lastAt: 0 });
  /** An element whose `--mic-level` (0..1) follows the mic, for a level meter. */
  const meterRef = useRef<HTMLButtonElement | null>(null);

  const cbRef = useRef(onUtterance);
  useEffect(() => {
    cbRef.current = onUtterance;
  }, [onUtterance]);
  const captionRef = useRef(onCaption);
  useEffect(() => {
    captionRef.current = onCaption;
  }, [onCaption]);

  const audioRef = useRef<{ stream: MediaStream; ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);
  const recRef = useRef<Recording | null>(null);
  const vadRef = useRef(createVad({ pauseMs: TUNING.PAUSE_MS, maxSegmentMs: TUNING.MAX_SEGMENT_MS }));
  const pausedRef = useRef(false);
  const wantRef = useRef(false);
  /** Set once the room is gone, so late transcripts are dropped. */
  const disposedRef = useRef(false);
  const pendingRef = useRef(0);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const mimeRef = useRef<string | null>(null);

  useEffect(() => {
    mimeRef.current = pickMimeType();
    setSupported(Boolean(mimeRef.current && navigator.mediaDevices?.getUserMedia));
  }, []);

  const refreshStatus = useCallback(() => {
    if (pendingRef.current > 0) return setStatus("transcribing");
    if (!wantRef.current) return setStatus("off");
    if (pausedRef.current) return setStatus("paused");
    if (vadRef.current.speaking()) return setStatus("hearing");
    setStatus("listening");
  }, []);

  const transcribe = useCallback(
    async (audio: Blob, signal?: AbortSignal): Promise<string> => {
      const res = await fetch(`/api/sessions/${sessionId}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": audio.type, "X-Language": navigator.language || "en" },
        body: audio,
        signal,
      });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't transcribe that. Try again, or type it.");
      return body.text ?? "";
    },
    [sessionId],
  );

  /** Sends a finished recording to Whisper; results are emitted in spoken order. */
  const send = useCallback(
    (blob: Blob, rec: Recording) => {
      pendingRef.current++;
      refreshStatus();
      const request = (rec.early ?? Promise.resolve(null))
        .then((early) => early ?? transcribe(blob))
        .catch((e: Error) => {
          setError(e.message || "Couldn't reach the transcriber. Check your connection, or type instead.");
          return "";
        });
      chainRef.current = chainRef.current.then(async () => {
        const text = await request;
        pendingRef.current--;
        refreshStatus();
        setCaption((c) => (c?.rec === rec ? null : c));
        if (text && !disposedRef.current) {
          setError(null);
          cbRef.current(text);
        }
      });
    },
    [transcribe, refreshStatus],
  );

  const startRecorder = useCallback(() => {
    const audio = audioRef.current;
    const mimeType = mimeRef.current;
    if (!audio || !mimeType || recRef.current) return;
    const recorder = new MediaRecorder(audio.stream, { mimeType });
    const rec: Recording = { recorder, chunks: [], startedAt: Date.now(), early: null, captionedAt: 0 };
    recorder.ondataavailable = (e) => {
      if (e.data.size) rec.chunks.push(e.data);
    };
    recRef.current = rec;
    recorder.start(CHUNK_MS);
  }, []);

  /**
   * Transcribes the recording so far. A missed caption doesn't matter (the next
   * one, or the finished utterance, replaces it), so failures are ignored.
   *
   * At the start of a pause the Teacher has probably finished, so that caption
   * is kept as the utterance's transcript unless they start talking again.
   */
  const updateCaption = useCallback(
    (now: number) => {
      const rec = recRef.current;
      const job = captionJob.current;
      if (!rec || !rec.chunks.length) return;
      const quiet = vadRef.current.quietFor(now);
      if (quiet < FRAME_MS) rec.early = null;
      const settling = quiet >= SETTLE_MS;
      if (settling) {
        if (rec.early) return;
        job.abort?.abort();
      } else {
        // Each caption covers the whole utterance, so slow down as it gets longer.
        const wait = Math.max(TUNING.CAPTION_MS, (now - rec.startedAt) * 0.2);
        // A slow caption only holds up the next one for so long.
        if (now - job.lastAt < (job.abort ? wait * 2 : wait)) return;
      }
      const abort = new AbortController();
      captionJob.current = { abort, lastAt: now };
      const text = transcribe(new Blob(rec.chunks, { type: rec.recorder.mimeType.split(";")[0] }), abort.signal).catch(() => null);
      if (settling) rec.early = text;
      void text.then((t) => {
        if (captionJob.current.abort === abort) captionJob.current.abort = null;
        // Captions can come back out of order; an older one never replaces a newer.
        if (!t || recRef.current !== rec || now < rec.captionedAt) return;
        rec.captionedAt = now;
        setCaption({ rec, text: t });
        captionRef.current?.(t, settling);
      });
    },
    [transcribe],
  );

  /** Stops the current recording; sends it to Whisper when `keep` is set. */
  const stopRecorder = useCallback(
    (keep: boolean) => {
      const rec = recRef.current;
      recRef.current = null;
      if (!keep || !rec?.early) captionJob.current.abort?.abort();
      captionJob.current.abort = null;
      if (!keep) setCaption((c) => (c?.rec === rec ? null : c));
      if (!rec || rec.recorder.state === "inactive") return;
      if (keep) {
        rec.recorder.onstop = () => send(new Blob(rec.chunks, { type: rec.recorder.mimeType.split(";")[0] }), rec);
      }
      rec.recorder.stop();
    },
    [send],
  );

  const onFrame = useCallback(
    (analyser: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const level = Math.sqrt(sum / buf.length);
      meterRef.current?.style.setProperty("--mic-level", String(Math.min(1, level * 8)));
      if (pausedRef.current) return;

      const now = Date.now();
      const event = vadRef.current.feed(level, now);
      if (event === "end" || event === "cut") {
        stopRecorder(true);
        startRecorder();
      } else if (event === "discard") {
        stopRecorder(false);
        startRecorder();
      } else if (!vadRef.current.speaking() && recRef.current && now - recRef.current.startedAt > MAX_IDLE_RECORDING_MS) {
        // Nobody's talking: restart so the next utterance doesn't carry a long silence.
        stopRecorder(false);
        startRecorder();
      }
      if (event === "start") captionJob.current.lastAt = now;
      else if (!event && vadRef.current.speaking()) updateCaption(now);
      if (event) refreshStatus();
    },
    [startRecorder, stopRecorder, refreshStatus, updateCaption],
  );

  /** Releases the mic; `keep` still transcribes a sentence that was under way. */
  const shutdown = useCallback((keep: boolean) => {
    stopRecorder(keep && vadRef.current.speaking());
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      clearInterval(audio.timer);
      audio.stream.getTracks().forEach((t) => t.stop());
      void audio.ctx.close();
    }
    vadRef.current.reset();
    meterRef.current?.style.setProperty("--mic-level", "0");
  }, [stopRecorder]);

  const start = useCallback(async () => {
    wantRef.current = true;
    setOn(true);
    setError(null);
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!wantRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      const timer = setInterval(() => onFrame(analyser, buf), FRAME_MS);
      audioRef.current = { stream, ctx, timer };
      vadRef.current.reset();
      if (!pausedRef.current) startRecorder();
      try {
        localStorage.setItem(PREF_KEY, "on");
      } catch {}
      refreshStatus();
    } catch (e) {
      wantRef.current = false;
      setOn(false);
      setStatus("off");
      const name = (e as Error).name;
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow it in your browser's site settings, or keep typing."
          : name === "NotFoundError"
            ? "No microphone found. Plug one in, or keep typing."
            : "Couldn't start the microphone. Try again, or keep typing.",
      );
    }
  }, [onFrame, startRecorder, refreshStatus]);

  const toggle = useCallback(() => {
    if (wantRef.current) {
      wantRef.current = false;
      setOn(false);
      shutdown(true);
      refreshStatus();
      try {
        localStorage.setItem(PREF_KEY, "off");
      } catch {}
    } else void start();
  }, [start, shutdown, refreshStatus]);

  /** Stop listening while a student speaks; drop anything half-heard. */
  const pause = useCallback(() => {
    pausedRef.current = true;
    stopRecorder(false);
    vadRef.current.reset();
    refreshStatus();
  }, [stopRecorder, refreshStatus]);

  const resume = useCallback(() => {
    pausedRef.current = false;
    vadRef.current.reset();
    startRecorder();
    refreshStatus();
  }, [startRecorder, refreshStatus]);

  // Turn the mic back on if the Teacher left it on last time and access is already granted.
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    (async () => {
      try {
        if (localStorage.getItem(PREF_KEY) !== "on") return;
        const perm = await navigator.permissions?.query({ name: "microphone" as PermissionName });
        if (!cancelled && perm?.state === "granted" && !wantRef.current) void start();
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [supported, start]);

  useEffect(
    () => {
      disposedRef.current = false;
      return () => {
        disposedRef.current = true;
        wantRef.current = false;
        shutdown(false);
      };
    },
    [shutdown],
  );

  /** Callback ref for the element that shows the mic level. */
  const meter = useCallback((el: HTMLButtonElement | null) => {
    meterRef.current = el;
  }, []);

  return { supported, on, status, interim: caption?.text ?? "", toggle, error, pause, resume, meter };
}
