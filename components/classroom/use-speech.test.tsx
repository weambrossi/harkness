// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useSpeech } from "./use-speech";

let level = 0;

class FakeRecorder {
  static isTypeSupported = () => true;
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  timer?: ReturnType<typeof setInterval>;
  start(every?: number) {
    this.state = "recording";
    if (every) this.timer = setInterval(() => this.ondataavailable?.({ data: new Blob(["audio"]) }), every);
  }
  stop() {
    clearInterval(this.timer);
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"]) });
    this.onstop?.();
  }
}

class FakeAudioContext {
  createAnalyser() {
    return { fftSize: 0, getFloatTimeDomainData: (b: Float32Array) => b.fill(level) };
  }
  createMediaStreamSource() {
    return { connect() {} };
  }
  async close() {}
}

let reply: (text: string) => void;

beforeEach(() => {
  vi.useFakeTimers();
  level = 0;
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise((resolve) => (reply = (text) => resolve(Response.json({ text }))))),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function listening() {
  const onUtterance = vi.fn();
  const hook = renderHook(() => useSpeech("s1", onUtterance));
  await act(async () => hook.result.current.toggle());
  await act(async () => void vi.advanceTimersByTime(400));
  return { ...hook, onUtterance };
}

async function talk() {
  level = 0.3;
  await act(async () => void vi.advanceTimersByTime(800));
}

test("turning the mic off mid-sentence still delivers the sentence", async () => {
  const { result, onUtterance } = await listening();
  await talk();
  expect(result.current.status).toBe("hearing");
  await act(async () => result.current.toggle());
  expect(result.current.on).toBe(false);
  expect(result.current.status).toBe("transcribing");
  await act(async () => {
    reply("Photosynthesis makes sugar.");
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(onUtterance).toHaveBeenCalledWith("Photosynthesis makes sugar.");
  expect(result.current.status).toBe("off");
});

test("turning the mic off in silence sends nothing", async () => {
  const { result } = await listening();
  await act(async () => result.current.toggle());
  expect(fetch).not.toHaveBeenCalled();
  expect(result.current.status).toBe("off");
});

test("a transcript that arrives after leaving the room is dropped", async () => {
  const { result, unmount, onUtterance } = await listening();
  await talk();
  await act(async () => result.current.toggle());
  unmount();
  reply("Too late.");
  await vi.advanceTimersByTimeAsync(0);
  expect(onUtterance).not.toHaveBeenCalled();
});

test("listening picks up again after a student pause", async () => {
  const { result } = await listening();
  act(() => result.current.pause());
  expect(result.current.status).toBe("paused");
  act(() => result.current.resume());
  await talk();
  expect(result.current.status).toBe("hearing");
});

test("words show up while the Teacher is still talking, then give way to the finished sentence", async () => {
  const { result, onUtterance } = await listening();
  level = 0.3;
  await act(async () => void vi.advanceTimersByTime(1600));
  await act(async () => {
    reply("Photosynthesis makes");
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(result.current.interim).toBe("Photosynthesis makes");
  expect(onUtterance).not.toHaveBeenCalled();

  level = 0;
  await act(async () => void vi.advanceTimersByTime(1500));
  await act(async () => {
    reply("Photosynthesis makes sugar.");
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(onUtterance).toHaveBeenCalledExactlyOnceWith("Photosynthesis makes sugar.");
  expect(result.current.interim).toBe("");
  // One caption, then one transcript started as the pause began and kept.
  expect(fetch).toHaveBeenCalledTimes(2);
});
