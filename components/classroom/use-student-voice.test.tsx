// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useStudentVoice } from "./use-student-voice";

beforeEach(() => {
  // Never answers: the student stays "talking" until stopped.
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  const onStart = vi.fn();
  const onEnd = vi.fn();
  const hook = renderHook(() => useStudentVoice("s1", { onStart, onEnd }));
  return { ...hook, onStart, onEnd };
}

test("cutting a student off fires onEnd once, so the mic resumes", () => {
  const { result, onStart, onEnd } = setup();
  act(() => void result.current.speak("q1"));
  expect(onStart).toHaveBeenCalledTimes(1);
  act(() => result.current.stop());
  act(() => result.current.stop());
  expect(onEnd).toHaveBeenCalledTimes(1);
  expect(result.current.voice.active).toBe(false);
});

test("stopping when nobody is talking does not fire onEnd", () => {
  const { result, onEnd } = setup();
  act(() => result.current.stop());
  expect(onEnd).not.toHaveBeenCalled();
});

test("switching straight to another question keeps the mic paused", () => {
  const { result, onEnd } = setup();
  act(() => void result.current.speak("q1"));
  act(() => void result.current.speak("q2"));
  expect(onEnd).not.toHaveBeenCalled();
});
