"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createSegmenter } from "@/lib/speech/segmenter";
import { TUNING } from "@/lib/session/tuning";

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
 * Teacher speech-to-text with the browser's Web Speech API (SPEC §4).
 * Continuous with interim results, auto-restarts when the browser stops it,
 * and emits one utterance per pause. `pause()` is used while a student speaks,
 * so their voice isn't transcribed as the Teacher's.
 */
export function useSpeech(onUtterance: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false); // Teacher wants the mic on
  const pausedRef = useRef(false); // temporarily paused (student speaking)
  const segRef = useRef(createSegmenter({ pauseMs: TUNING.PAUSE_MS, maxSegmentMs: TUNING.MAX_SEGMENT_MS }));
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

  // Emit utterances when the Teacher pauses.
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

  /** Stop listening while a student speaks; drop anything half-heard. */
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

  useEffect(() => () => stopRecognition(), [stopRecognition]);

  return { supported, on, toggle, caption, error, pause, resume };
}
