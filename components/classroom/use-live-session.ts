"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openQuestionFor, raisedQuestions, reduce, replay } from "@/lib/session/machine";
import { currentExchange } from "@/lib/session/exchange";
import { emoteFor } from "@/lib/session/emotes";
import { TUNING } from "@/lib/session/tuning";
import type { LiveAction, SessionEvent } from "@/lib/session/types";
import type { AvatarState } from "@/lib/students/types";

function mergeEvents(prev: SessionEvent[], incoming: SessionEvent[]): SessionEvent[] {
  if (!incoming.length) return prev;
  const bySeq = new Map(prev.map((e) => [e.seq, e]));
  for (const e of incoming) bySeq.set(e.seq, e);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

type PendingLine = { id: string; at: number; afterSeq: number; payload: Extract<SessionEvent, { type: "teacher_utterance" }>["payload"] };

/**
 * Client side of the live loop: folds server events into state with the
 * shared reducer, sends actions, and runs the clocks (timer, 45 s hand expiry).
 */
export function useLiveSession(sessionId: string, initialEvents: SessionEvent[]) {
  const [events, setEvents] = useState(initialEvents);
  const [inFlight, setInFlight] = useState(0);
  const [reviewing, setReviewing] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** Things the Teacher said that the server hasn't confirmed yet. */
  const [pendingLines, setPendingLines] = useState<PendingLine[]>([]);
  const confirmed = useMemo(() => replay(events), [events]);
  // The server replies only after the class has reacted, which takes seconds, so
  // the Teacher's own words are folded in straight away.
  const state = useMemo(
    () =>
      pendingLines
        .filter((p) => !events.some((e) => e.type === "teacher_utterance" && e.seq > p.afterSeq && e.payload.text === p.payload.text))
        .reduce((s, p) => reduce(s, { id: p.id, seq: s.lastSeq + 1, at: p.at, type: "teacher_utterance", payload: p.payload }), confirmed),
    [confirmed, events, pendingLines],
  );
  const lastSeqRef = useRef(confirmed.lastSeq);
  useEffect(() => {
    lastSeqRef.current = confirmed.lastSeq;
  }, [confirmed.lastSeq]);

  const act = useCallback(
    async (action: LiveAction): Promise<{ ok: boolean; error?: string }> => {
      const talks = action.type === "teach" || action.type === "answer";
      setInFlight((n) => n + 1);
      const lineId = `pending-${crypto.randomUUID()}`;
      if (talks) {
        setReviewing((n) => n + 1);
        const payload = { text: action.text.trim(), input: action.input, ...(action.type === "answer" ? { role: "answer" as const, questionId: action.questionId } : { role: "teaching" as const }) };
        setPendingLines((prev) => [...prev, { id: lineId, at: Date.now(), afterSeq: lastSeqRef.current, payload }]);
      }
      try {
        const res = await fetch(`/api/sessions/${sessionId}/act`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, afterSeq: lastSeqRef.current }),
        });
        const body = (await res.json().catch(() => ({}))) as { events?: SessionEvent[]; error?: string };
        if (body.events) setEvents((prev) => mergeEvents(prev, body.events!));
        if (!res.ok) {
          if (action.type !== "expire" && action.type !== "tick") setError(body.error ?? "Something went wrong.");
          return { ok: false, error: body.error };
        }
        setError(null);
        return { ok: true };
      } catch {
        setError("Lost connection to the classroom. Check that the app is still running.");
        return { ok: false };
      } finally {
        setInFlight((n) => n - 1);
        if (talks) {
          setReviewing((n) => n - 1);
          setPendingLines((prev) => prev.filter((p) => p.id !== lineId));
        }
      }
    },
    [sessionId],
  );

  // The class answers in pieces (a hand, then how an answer landed), so show
  // each one as it's saved instead of waiting for the whole reply.
  const waiting = reviewing > 0;
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/events?after=${lastSeqRef.current}`);
        const body = (await res.json()) as { events?: SessionEvent[] };
        if (!stopped && body.events) setEvents((prev) => mergeEvents(prev, body.events!));
      } catch {}
      if (!stopped) timer = setTimeout(poll, 400);
    };
    timer = setTimeout(poll, 250);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting, sessionId]);

  /** Lets the class start thinking about words the Teacher is still saying. */
  const draft = useCallback(
    (text: string) =>
      fetch(`/api/sessions/${sessionId}/act`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: text }) }).then(
        () => {},
        () => {},
      ),
    [sessionId],
  );

  // Clock: drives the timer display, Happy timeouts, and hand expiry.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Lower ignored hands after 45 s (the server double-checks the time).
  const expirySent = useRef(new Set<string>());
  useEffect(() => {
    if (state.ended) return;
    for (const q of raisedQuestions(state)) {
      if (now - q.raisedAt >= TUNING.HAND_EXPIRY_MS && !expirySent.current.has(q.id)) {
        expirySent.current.add(q.id);
        act({ type: "expire", questionId: q.id });
      }
    }
  }, [now, state, act]);

  // Record timer zero once.
  const tickSent = useRef(false);
  useEffect(() => {
    if (!state.ended && !state.timerZero && state.timerEndsAt && now >= state.timerEndsAt && !tickSent.current) {
      tickSent.current = true;
      act({ type: "tick" });
    }
  }, [now, state, act]);

  // When the last judgement for each student happened (for the Happy state).
  const judgedAt = useMemo(() => {
    const map = new Map<string, { at: number; resolved: boolean }>();
    for (const e of events) {
      if (e.type !== "answer_judged") continue;
      const q = state.questions[e.payload.questionId];
      if (q) map.set(q.studentId, { at: e.at, resolved: e.payload.resolved });
    }
    return map;
  }, [events, state.questions]);

  const avatarState = useCallback(
    (studentId: string): AvatarState => {
      const q = openQuestionFor(state, studentId);
      if (q?.status === "raised") return "raised";
      if (q?.status === "answered") return "thinking";
      const j = judgedAt.get(studentId);
      if (j?.resolved && now - j.at < TUNING.HAPPY_MS) return "happy";
      if (state.pendingFollowUps.some((f) => f.studentId === studentId)) return "confused";
      if (j && !j.resolved && now - j.at < TUNING.HAPPY_MS) return "confused";
      if (reviewing > 0 && !q) return "thinking";
      return "idle";
    },
    [state, judgedAt, now, reviewing],
  );

  const emote = useCallback(
    (studentId: string, teacherBusy: boolean) => emoteFor(studentId, { state, events, now, reviewing: reviewing > 0, teacherBusy }),
    [state, events, now, reviewing],
  );
  const exchange = useMemo(() => currentExchange(state, events, now), [state, events, now]);

  const remainingMs = Math.max(0, state.timerEndsAt - now);

  return { state, events, act, draft, inFlight, reviewing: reviewing > 0, error, setError, now, remainingMs, avatarState, emote, exchange };
}
