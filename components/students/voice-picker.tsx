"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { Select } from "@/components/ui/form";

type Voice = { id: string; name: string; description: string };

/**
 * ElevenLabs voice picker (M6, T6.6). The list comes from our server route, so
 * the ElevenLabs key never reaches the browser. Without a key it shows only
 * "No voice (text only)" plus the currently chosen ID.
 */
export function VoicePicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [error, setError] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/voices")
      .then(async (res) => {
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(body.error);
        setVoices(body.voices ?? []);
      })
      .catch(() => !cancelled && setVoices([]));
    return () => {
      cancelled = true;
      audio.current?.pause();
    };
  }, []);

  function preview() {
    if (!value) return;
    if (playing) {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    const el = new Audio(`/api/voices/${encodeURIComponent(value)}/preview`);
    audio.current = el;
    el.onended = () => setPlaying(false);
    el.onerror = () => {
      setPlaying(false);
      setError("Couldn't play a preview for this voice.");
    };
    setPlaying(true);
    el.play().catch(() => setPlaying(false));
  }

  const known = voices?.some((v) => v.id === value);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Select
          aria-label="Voice"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={voices == null}
        >
          <option value="">No voice (text only)</option>
          {value && !known && <option value={value}>Current voice ({value.slice(0, 8)}…)</option>}
          {voices?.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {v.description ? ` · ${v.description}` : ""}
            </option>
          ))}
        </Select>
        <button
          type="button"
          onClick={preview}
          disabled={!value}
          aria-label={playing ? "Stop preview" : "Play voice preview"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line text-ink-muted hover:bg-panel-hover hover:text-ink disabled:opacity-40"
        >
          {playing ? <Square size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
        </button>
      </div>
      {error && <p className="text-small text-ink-muted">{error}</p>}
    </div>
  );
}
