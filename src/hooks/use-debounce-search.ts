'use client';

import { useState, useEffect, useRef } from 'react';

/**
 * Kolom Pencarian field names for partial search (§6.1).
 * Search can be performed based on any of these fields.
 */
export const SEARCH_FIELDS = ['nama', 'nik', 'no_kk'] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];

/**
 * Debounce delay in milliseconds (§6.2).
 * Must be within 300–500 ms range to prevent excessive backend requests.
 */
export const DEBOUNCE_DELAY_MS = 400;

interface UseDebounceSearchOptions {
  /**
   * Delay in ms before the debounced query is updated.
   * Defaults to DEBOUNCE_DELAY_MS (400 ms), within the 300–500 ms spec range.
   */
  delay?: number;
}

interface UseDebounceSearchReturn {
  /** The raw query value controlled by the input. */
  query: string;
  /** Setter for the raw query — bind to the input's onChange. */
  setQuery: (value: string) => void;
  /**
   * The debounced query value — use this to trigger backend requests.
   * Updated only after the user stops typing for `delay` ms (§6.2).
   */
  debouncedQuery: string;
}

/**
 * Hook for debounced partial-search inputs.
 *
 * §6.1 — Partial search: supports `nama`, `nik`, `no_kk` fields.
 * §6.2 — Debounce: query is executed 300–500 ms after the user stops typing,
 *         preventing excessive backend requests.
 *
 * Usage:
 *   const { query, setQuery, debouncedQuery } = useDebounceSearch();
 *   // Bind `query` / `setQuery` to the input element.
 *   // Use `debouncedQuery` to trigger backend/API requests.
 */
export function useDebounceSearch(
  options?: UseDebounceSearchOptions,
): UseDebounceSearchReturn {
  const delay = options?.delay ?? DEBOUNCE_DELAY_MS;

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Clear previous timer on each keystroke (§6.2 debounce)
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      setDebouncedQuery(query);
    }, delay);

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, [query, delay]);

  return { query, setQuery, debouncedQuery };
}
