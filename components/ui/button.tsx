import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Buttons (docs/DESIGN.md "Highlighter stroke"):
 * - primary: solid ink pill
 * - secondary: hairline border; highlighter swipes in on hover
 * - text: no border; highlighter swipes in on hover
 * - danger: for destructive confirms only
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-body font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper transition-transform hover:-translate-y-px hover:opacity-90 active:translate-y-0",
        secondary: "border border-line bg-panel text-ink hover:bg-panel-hover",
        text: "text-ink",
        danger: "bg-danger text-white hover:opacity-90",
      },
      size: {
        sm: "h-8 px-3 text-small",
        md: "h-9 px-4",
        lg: "h-11 px-5",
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
