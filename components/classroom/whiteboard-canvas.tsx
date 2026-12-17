"use client";

import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useEffect, useState } from "react";

/**
 * Excalidraw canvas (loaded client-only via next/dynamic). The scene lives in
 * memory for the session (open question #21: not saved yet).
 */
export default function WhiteboardCanvas({
  initialElements,
  onChange,
}: {
  initialElements: readonly unknown[];
  onChange: (elements: readonly unknown[]) => void;
}) {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  // Follow the app theme (data-theme on <html>).
  useEffect(() => {
    const read = () => setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  return (
    <Excalidraw
      theme={theme}
      initialData={{ elements: initialElements as never, appState: { viewBackgroundColor: "transparent" } }}
      onChange={(elements) => onChange(elements)}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: true } }}
    />
  );
}
