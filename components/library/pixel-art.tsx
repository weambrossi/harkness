import type { Rating } from "@/lib/scoring/strength";
import { COIN_COLORS, COIN_H, COIN_W, coinSprite, iconRects, PIXEL_ICONS } from "@/lib/library/coin";
import type { Rect } from "@/lib/library/pixels";

export function Rects({ rects }: { rects: Rect[] }) {
  return rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.c} />);
}

type IconName = keyof typeof PIXEL_ICONS;

/** A chunky pixel icon in the current text colour. `scale` is CSS pixels per art pixel. */
export function PixelIcon({ name, scale = 2, className }: { name: IconName; scale?: number | string; className?: string }) {
  const rows = PIXEL_ICONS[name];
  const [w, h] = [rows[0].length, rows.length];
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      style={{ width: `calc(${scale} * ${w}px)`, height: `calc(${scale} * ${h}px)` }}
      shapeRendering="crispEdges"
      aria-hidden
    >
      <Rects rects={iconRects(name)} />
    </svg>
  );
}

/** The face of a road stop, sized in art pixels so it matches the library behind it. */
export function Coin({ tier, next = false, icon, number }: { tier: Rating | "untaught"; next?: boolean; icon?: IconName; number?: number }) {
  const rows = icon && PIXEL_ICONS[icon];
  return (
    <>
      <svg
        viewBox={`0 0 ${COIN_W} ${COIN_H}`}
        className="block"
        style={{ width: `calc(var(--px) * ${COIN_W})`, height: `calc(var(--px) * ${COIN_H})`, color: COIN_COLORS[tier].ink }}
        shapeRendering="crispEdges"
        aria-hidden
      >
        <Rects rects={coinSprite(tier, next)} />
        {rows && (
          <g transform={`translate(${22 - Math.floor(rows[0].length / 2)} ${Math.round(15.5 - rows.length / 2)})`}>
            <Rects rects={iconRects(icon)} />
          </g>
        )}
      </svg>
      {number != null && (
        <span className="absolute inset-x-0 font-display" style={{ top: "calc(var(--px) * 8)", lineHeight: "calc(var(--px) * 16)", fontSize: "calc(var(--px) * 13)", color: COIN_COLORS.untaught.ink }} aria-hidden>
          {number}
        </span>
      )}
    </>
  );
}
