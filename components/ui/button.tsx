import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Buttons (docs/DESIGN.md "Highlighter stroke"):
 * - primary: yellow, in a timber frame
 * - secondary: parchment in a timber frame; highlighter swipes in on hover
 * - dark: the main button on a colour card
 * - text: no border; highlighter swipes in on hover
 * - danger: for destructive confirms only
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-display text-label transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "pixel-frame bg-pop-yellow text-sticky-ink transition-transform hover:-translate-y-0.5 active:translate-y-0.5",
        // On a colour card, where yellow could vanish.
        dark: "pixel-frame bg-[#3a2318] text-[#fff3d3] transition-transform hover:-translate-y-0.5 active:translate-y-0.5",
        secondary: "pixel-frame bg-panel text-ink hover:bg-panel-hover",
        text: "text-ink",
        danger: "pixel-frame bg-danger text-danger-ink hover:opacity-90",
      },
      size: {
        sm: "h-8 px-3 text-[18px]",
        md: "h-9 px-4",
        lg: "h-11 px-5",
        xl: "h-[50px] px-6 text-[25px]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type ButtonProps = ComponentPropsWithoutRef<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, children, type = "button", ...props }: ButtonProps) {
  const swipe = variant === "secondary" || variant === "text" || variant == null;
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {swipe ? <span className="hl hl-swipe inline-flex items-center gap-2">{children}</span> : children}
    </button>
  );
}
