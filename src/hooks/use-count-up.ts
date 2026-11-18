"use client";

import { useEffect, useRef, useState } from "react";

interface UseCountUpOptions {
  /** Target numeric value */
  target: number;
  /** Duration of the animation in ms (default 1500) */
  duration?: number;
  /** Decimal places to display (default 0) */
  decimals?: number;
  /** Start animation only when element is in viewport (default true) */
  triggerOnView?: boolean;
}

/**
 * useCountUp — §18.3 Count Up Animation
 *
 * Animates a number from 0 → target using requestAnimationFrame.
 * When triggerOnView is true (default), animation starts only once
 * the ref element enters the viewport (IntersectionObserver).
 *
 * Respects `prefers-reduced-motion` (WCAG 2.1 AA §2.1): value is
 * set immediately without animation when user prefers reduced motion.
 */
export function useCountUp({
  target,
  duration = 1500,
  decimals = 0,
  triggerOnView = true,
}: UseCountUpOptions) {
  const [value, setValue] = useState(0);
  const [hasStarted, setHasStarted] = useState(!triggerOnView);
  const elementRef = useRef<HTMLElement>(null);
  const rafRef = useRef<number | null>(null);

  // Observe viewport entry when triggerOnView is active
  useEffect(() => {
    if (!triggerOnView) return;
    const el = elementRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    return () => observer.disconnect();
  }, [triggerOnView]);

  // Run animation once hasStarted flips to true
  useEffect(() => {
    if (!hasStarted) return;

    // Respect prefers-reduced-motion (WCAG 2.1 AA)
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced) {
      setValue(target);
      return;
    }

    const startTime = performance.now();
    const factor = Math.pow(10, decimals);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // ease-out quad for natural deceleration
      const eased = 1 - (1 - progress) * (1 - progress);
      const current =
        Math.round(eased * target * factor) / factor;
      setValue(current);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [hasStarted, target, duration, decimals]);

  return { value, elementRef };
}
