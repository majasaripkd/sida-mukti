import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Button — §18.4 Easing, §18.5 Loading Spinner, §18.6 Animasi Tombol
 *
 * Variants:
 *  - default        → primary (hijau daun segar)
 *  - pill           → primary pill-shaped (§18.5)
 *  - secondary      → secondary (§18.5)
 *  - danger         → danger/destructive (§18.5)
 *  - outline        → border only
 *  - ghost          → no border
 *  - link           → underline text
 *
 * All interactive states (hover/focus/active/disabled) use
 * ease-in-out with 300ms transition (§18.4).
 *
 * When `isLoading` is true the button shows a spinner indicator
 * that runs indefinitely (§18.5) and element appearance uses 500ms (§18.5).
 */

const buttonVariants = cva(
  [
    // Base — layout & typography
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    "text-sm font-medium",
    // Ring for focus
    "ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    // §18.4 ease-in-out on all interactive states, 300ms transition
    "transition-all duration-300 ease-in-out",
    // SVG sizing
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    // §18.4 disabled state
    "disabled:pointer-events-none disabled:opacity-50",
    // §18.4 active state scale feedback
    "active:scale-[0.97]",
  ].join(" "),
  {
    variants: {
      variant: {
        /** Primary — hijau daun segar */
        default:
          "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-[0_0_12px_rgba(34,197,94,0.35)] focus-visible:ring-primary",
        /** Primary pill-shaped — §18.5 spinner candidate */
        pill: "rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-[0_0_12px_rgba(34,197,94,0.35)] focus-visible:ring-primary",
        /** Secondary — §18.5 */
        secondary:
          "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80 focus-visible:ring-primary",
        /** Danger/destructive — §18.5 */
        danger:
          "bg-danger text-danger-foreground shadow-sm hover:bg-danger/90 hover:shadow-[0_0_12px_rgba(239,68,68,0.3)] focus-visible:ring-danger",
        /** Keep old alias for compatibility */
        destructive:
          "bg-danger text-danger-foreground shadow-sm hover:bg-danger/90 hover:shadow-[0_0_12px_rgba(239,68,68,0.3)] focus-visible:ring-danger",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground focus-visible:ring-primary",
        ghost: "hover:bg-accent hover:text-accent-foreground focus-visible:ring-primary",
        link: "text-primary underline-offset-4 hover:underline focus-visible:ring-primary",
      },
      size: {
        default: "h-10 rounded-md px-4 py-2",
        sm: "h-9 rounded-md px-3 text-xs",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10 rounded-md",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /**
   * §18.5 — When true shows an indefinitely spinning loader.
   * - 300ms transition for interactive effects
   * - 500ms for element appearance during processing
   */
  isLoading?: boolean;
  /** Label displayed alongside the spinner when loading */
  loadingLabel?: React.ReactNode;
  /** Optional className for the loading label span */
  loadingLabelClassName?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      isLoading = false,
      loadingLabel,
      loadingLabelClassName,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const Comp = asChild ? Slot : "button";

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        {...props}
      >
        {isLoading ? (
          <>
            {/* §18.5: spinner running indefinitely, 500ms animation for appearance */}
            <Loader2
              className="h-4 w-4 animate-spin"
              style={{ animationDuration: "700ms" }}
              aria-hidden="true"
            />
            {/* Spinner element appearance: 500ms fade-in */}
            <span
              className={cn("animate-in fade-in", loadingLabelClassName)}
              style={{ animationDuration: "500ms" }}
            >
              {loadingLabel ?? children}
            </span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
