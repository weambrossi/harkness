"use client";

import { useEffect, useRef } from "react";
import { roadStops } from "@/lib/classrooms/road";
import { createLibraryScene, type LibraryScene } from "@/lib/library/scene";
import { cn } from "@/lib/utils";

/** Pixel art moves in steps, so this is plenty. */
const FRAME_MS = 55;

/**
 * The pixel-art library behind a page (docs/DESIGN.md "The library"). Decorative
 * only: hidden from assistive tech, never clickable, and still when the viewer
 * prefers reduced motion.
 *
 * With `stops` it fills its nearest positioned ancestor and lays the road's carpet under the
 * element marked `data-road`. Without, it fills the window behind the page sheet.
 * `quiet` is the live classroom: an empty, unmoving room around `data-table`, so
 * nothing competes with the class.
 */
export function LibraryCanvas({ stops, quiet = false, className }: { stops?: number; quiet?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    // The box the canvas is positioned against, which may be further up than its parent.
    const host = canvas && ((canvas.offsetParent as HTMLElement | null) ?? canvas.parentElement);
    const g = canvas?.getContext("2d");
    if (!canvas || !host || !g) return;

    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let scene: LibraryScene | null = null;
    let px = 3;
    let t = 0;
    let built = "";
    let queued = 0;

    function build() {
      queued = 0;
      if (!canvas || !host || !g) return;
      const box = host.getBoundingClientRect();
      px = parseFloat(getComputedStyle(root).getPropertyValue("--px")) || 3;
      const width = Math.ceil(box.width / px);
      const height = Math.ceil(box.height / px);
      const dark = root.dataset.theme === "dark";
      const road = host.querySelector("[data-road]")?.getBoundingClientRect();
      const sheet = stops == null ? document.querySelector(quiet ? "[data-table]" : "[data-sheet]")?.getBoundingClientRect() : undefined;
      const side = sheet ? Math.floor((sheet.left - box.left) / px) : 0;
      // Nothing to see: hidden behind a classroom's own library, or a page that fills the window.
      if (!width || !height || (stops == null && !quiet && side < 8)) {
        scene = null;
        built = "";
        canvas.style.opacity = "0";
        return;
      }
      const roadTop = road ? Math.round((road.top - box.top) / px) : 0;
      const key = [width, height, dark, roadTop, side].join();
      if (key === built) return;
      built = key;
      const middle = width / 2;
      scene = createLibraryScene({
        width,
        height,
        dark,
        quiet,
        road: road && stops ? roadStops(stops).map((s) => ({ x: Math.round(middle + s.x), y: roadTop + s.y })) : undefined,
        page: sheet ? { left: side, right: width - side } : undefined,
      });
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width * px}px`;
      canvas.style.height = `${height * px}px`;
      canvas.style.opacity = "1";
      scene.render(g, t);
    }
    const rebuild = () => {
      if (!queued) queued = requestAnimationFrame(build);
    };

    build();
    const size = new ResizeObserver(rebuild);
    size.observe(host);
    const road = host.querySelector("[data-road]");
    if (road) size.observe(road);
    const theme = new MutationObserver(rebuild);
    theme.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    const timer = window.setInterval(() => {
      if (!scene || quiet || document.hidden || reduced.matches) return;
      t++;
      scene.tick();
      // Only the part on screen, plus a little for scrolling.
      const top = canvas.getBoundingClientRect().top;
      scene.render(g, t, -top / px - 60, (window.innerHeight - top) / px + 60);
    }, FRAME_MS);

    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(queued);
      size.disconnect();
      theme.disconnect();
    };
  }, [stops, quiet]);

  return <canvas ref={ref} aria-hidden className={cn("library-canvas", className)} />;
}
