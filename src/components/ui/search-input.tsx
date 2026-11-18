'use client';

import * as React from 'react';
import { Search, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useDebounceSearch, DEBOUNCE_DELAY_MS } from '@/hooks/use-debounce-search';

export interface SearchInputProps
  extends Omit<React.ComponentProps<'input'>, 'onChange' | 'value' | 'type'> {
  /**
   * Called with the debounced query value (300–500 ms after last keystroke).
   * Use this callback to trigger backend requests (§6.2).
   * Partial search supports: nama, nik, no_kk (§6.1).
   */
  onDebouncedChange: (debouncedQuery: string) => void;
  /**
   * Optional debounce delay override.
   * Defaults to 400 ms (within 300–500 ms spec range per §6.2).
   */
  debounceDelay?: number;
}

/**
 * Search input for data listing screens.
 *
 * §6.1 — Partial search: placeholder communicates searchable fields (nama, nik, no_kk).
 * §6.2 — Debounce: `onDebouncedChange` is called only after typing pauses for
 *         debounceDelay ms (default 400 ms), preventing excessive backend requests.
 */
const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    { className, onDebouncedChange, debounceDelay = DEBOUNCE_DELAY_MS, ...props },
    ref,
  ) => {
    const { query, setQuery, debouncedQuery } = useDebounceSearch({
      delay: debounceDelay,
    });

    // Fire callback whenever debounced value changes
    React.useEffect(() => {
      onDebouncedChange(debouncedQuery);
    }, [debouncedQuery, onDebouncedChange]);

    return (
      <div className="relative flex items-center w-full">
        {/* Search icon — left */}
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />

        <input
          ref={ref}
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama, NIK, atau No. KK"
          className={cn(
            // Base layout
            'flex h-9 w-full rounded-md border border-input bg-background',
            // Padding — left for icon, right for clear button
            'pl-9 pr-9 py-1.5',
            // Typography
            'text-xs md:text-xs text-foreground placeholder:text-xs placeholder:text-muted-foreground',
            // §18.4 ease-in-out 300ms on focus/hover states
            'transition-all duration-300 ease-in-out',
            // Focus ring
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            'focus:border-primary',
            // Disabled
            'disabled:cursor-not-allowed disabled:opacity-50',
            // Remove native search clear button (browser-specific)
            '[&::-webkit-search-cancel-button]:hidden',
            className,
          )}
          {...props}
        />

        {/* §18.6 cari — Clear button with §18.4 ease-in-out micro-interaction */}
        {query.length > 0 && (
          <button
            type="button"
            id="search-clear-btn"
            onClick={() => setQuery('')}
            className={cn(
              "absolute right-3 top-1/2 -translate-y-1/2",
              "flex h-5 w-5 items-center justify-center rounded-full",
              "text-muted-foreground",
              // §18.4 ease-in-out 300ms, §18.6 cari micro-interaction
              "transition-all duration-300 ease-in-out",
              "hover:bg-gray-100 hover:text-foreground",
              "active:scale-90 focus:outline-none focus:ring-1 focus:ring-ring",
            )}
            aria-label="Hapus pencarian"
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  },
);
SearchInput.displayName = 'SearchInput';

export { SearchInput };
