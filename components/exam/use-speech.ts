"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createSegmenter } from "@/lib/speech/segmenter";

/* Minimal Web Speech API types (not in TypeScript's DOM lib). */
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Student speech-to-text with the browser's Web Speech API (best in Chrome/Edge).
 * Continuous with interim results, auto-restarts when the browser stops it,
 * and emits one phrase per pause; the exam screen appends phrases to the
 * answer draft. `pause()` is used while the examiner speaks, so its voice
 * isn't transcribed as the student's.
 */
export function useSpeech(onUtterance: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false); // student wants the mic on
  const pausedRef = useRef(false); // temporarily paused (examiner speaking)
  const segRef = useRef(createSegmenter({ pauseMs: 1_200, maxSegmentMs: 25_000 }));
  const lastHeardRef = useRef(0); // last time any words came in
  const cbRef = useRef(onUtterance);
  useEffect(() => {
    cbRef.current = onUtterance;
  }, [onUtterance]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection needs the browser
    setSupported(getCtor() != null);
  }, []);

  const restartRef = useRef<() => void>(() => {});
  const startRecognition = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.onresult = (e) => {
      let finalText = "";
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript + " ";
        else interim += r[0].transcript + " ";
      }
      if (pausedRef.current) return;
      if ((finalText + interim).trim()) lastHeardRef.current = Date.now();
      segRef.current.onResult({ finalText, interimText: interim, at: Date.now() });
      setCaption(segRef.current.current());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantRef.current = false;
        setOn(false);
        setError("Microphone access is blocked. Allow it in your browser's site settings, or keep typing.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        setError(`Speech recognition error: ${e.error}`);
      }
    };
    rec.onend = () => {
      recRef.current = null;
      // Browsers stop recognition after silence or ~60 s; restart while wanted.
      if (wantRef.current && !pausedRef.current) setTimeout(() => restartRef.current(), 150);
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
    }
  }, []);

  useEffect(() => {
    restartRef.current = startRecognition;
  }, [startRecognition]);

  const stopRecognition = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onend = null;
      rec.abort();
    }
  }, []);

  // Emit a phrase each time the student pauses.
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      const utterance = segRef.current.tick(Date.now());
      if (utterance) {
        setCaption("");
        cbRef.current(utterance);
      }
    }, 150);
    return () => clearInterval(t);
  }, [on]);

  const toggle = useCallback(() => {
    if (wantRef.current) {
      wantRef.current = false;
      setOn(false);
      stopRecognition();
      segRef.current.reset();
      setCaption("");
    } else {
      setError(null);
      wantRef.current = true;
      setOn(true);
      if (!pausedRef.current) startRecognition();
    }
  }, [startRecognition, stopRecognition]);

  /** Stop listening while the examiner speaks; drop anything half-heard. */
  const pause = useCallback(() => {
    pausedRef.current = true;
    stopRecognition();
    segRef.current.reset();
    setCaption("");
  }, [stopRecognition]);

  const resume = useCallback(() => {
    pausedRef.current = false;
    if (wantRef.current) startRecognition();
  }, [startRecognition]);

  /** Turn listening on or off (idempotent, unlike toggle). */
  const setListening = useCallback(
    (want: boolean) => {
      if (want !== wantRef.current) toggle();
    },
    [toggle],
  );

  /** Commit any half-heard phrase now (e.g. before auto-sending). */
  const flush = useCallback(() => {
    const text = segRef.current.current().trim();
    segRef.current.reset();
    setCaption("");
    if (text) cbRef.current(text);
  }, []);

  const lastHeard = useCallback(() => lastHeardRef.current, []);

  useEffect(() => () => stopRecognition(), [stopRecognition]);

  return { supported, on, toggle, setListening, flush, lastHeard, caption, error, pause, resume };
}
