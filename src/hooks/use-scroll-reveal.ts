"use client";

import { useEffect, useRef } from "react";

/**
 * useScrollReveal — §19.1 Scroll Reveal / Viewport Animation & Re-triggering
 *
 * Observes all elements matching `selector` within `containerRef`
 * and toggles the `.revealed` class when they enter/leave the viewport.
 *
 * Re-triggering (§19.1.7): when `retrigger` is true, elements lose
 * the .revealed class when they leave the viewport, allowing the
 * animation to play again when they re-enter.
 *
 * Respects prefers-reduced-motion (WCAG 2.1 AA).
 */
export function useScrollReveal(
  selector = ".scroll-reveal",
  retrigger = true
) {
  const containerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    // With reduced motion, reveal all immediately
    if (prefersReduced) {
      const elements = document.querySelectorAll<HTMLElement>(selector);
      elements.forEach((el) => {
        el.classList.add("revealed");
        el.style.transition = "none";
      });
      return;
    }

    const container = containerRef.current ?? document;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
          } else if (retrigger) {
            // §19.1.7: remove class so animation re-triggers on next enter
            entry.target.classList.remove("revealed");
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    const observeAll = () => {
      const elements = Array.from(
        container.querySelectorAll<HTMLElement>(selector)
      );
      elements.forEach((el) => observer.observe(el));
    };

    observeAll();

    const mutationObserver = new MutationObserver(() => {
      observeAll();
    });

    mutationObserver.observe(container, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
    };
  }, [selector, retrigger]);

  return containerRef;
}

/**
 * useScrollScrub — §19.1.5 Scroll Scrubbing
 *
 * Drives a scrub progress (0→1) based on scroll position within
 * the target element's visible range. The progress value can be
 * used to animate transforms, opacity, etc.
 *
 * Also toggles .scrubbed on matching elements once threshold is met.
 */
export function useScrollScrub(selector = ".scrub-reveal", threshold = 0.25) {
  useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced) {
      document.querySelectorAll(selector).forEach((el) => {
        el.classList.add("scrubbed");
      });
      return;
    }

    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(selector)
    );

    const onScroll = () => {
      const scrollY = window.scrollY;
      const winH = window.innerHeight;

      elements.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const elTop = rect.top + scrollY;
        const triggerPoint = elTop - winH * (1 - threshold);

        if (scrollY >= triggerPoint) {
          el.classList.add("scrubbed");
        } else {
          // §19.1.7 re-trigger: remove class when scrolled back up
          el.classList.remove("scrubbed");
        }
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    // Run once on mount
    onScroll();

    return () => window.removeEventListener("scroll", onScroll);
  }, [selector, threshold]);
}
