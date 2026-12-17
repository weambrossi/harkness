"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openQuestionFor, raisedQuestions, replay } from "@/lib/session/machine";
import { TUNING } from "@/lib/session/tuning";
import type { LiveAction, SessionEvent } from "@/lib/session/types";
import type { AvatarState } from "@/lib/students/types";

function mergeEvents(prev: SessionEvent[], incoming: SessionEvent[]): SessionEvent[] {
  if (!incoming.length) return prev;
  const bySeq = new Map(prev.map((e) => [e.seq, e]));
  for (const e of incoming) bySeq.set(e.seq, e);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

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
  const state = useMemo(() => replay(events), [events]);
  const lastSeqRef = useRef(state.lastSeq);
  useEffect(() => {
    lastSeqRef.current = state.lastSeq;
  }, [state.lastSeq]);

  const act = useCallback(
    async (action: LiveAction): Promise<{ ok: boolean; error?: string }> => {
      const talks = action.type === "teach" || action.type === "answer";
      setInFlight((n) => n + 1);
      if (talks) setReviewing((n) => n + 1);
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
        if (talks) setReviewing((n) => n - 1);
      }
    },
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
      const j = judgedAt.get(studentId);
      if (j?.resolved && now - j.at < TUNING.HAPPY_MS) return "happy";
      if (state.pendingFollowUps.some((f) => f.studentId === studentId)) return "confused";
      if (j && !j.resolved && now - j.at < TUNING.HAPPY_MS) return "confused";
      if (reviewing > 0 && !q) return "thinking";
      return "idle";
    },
    [state, judgedAt, now, reviewing],
  );

  const remainingMs = Math.max(0, state.timerEndsAt - now);

  return { state, events, act, inFlight, reviewing: reviewing > 0, error, setError, now, remainingMs, avatarState };
}
