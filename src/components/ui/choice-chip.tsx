'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// ChoiceChip
// ---------------------------------------------------------------------------

export interface ChoiceChipProps
  extends Omit<React.ComponentProps<'button'>, 'onClick'> {
  /** Whether this chip is currently selected. */
  selected: boolean;
  /** Called when the chip is clicked — toggle selected state from outside. */
  onToggle: () => void;
  /**
   * Optional status color override for chips that carry a specific semantic meaning
   * (e.g. "Positif" in danger red, "Negatif" in success green).
   *
   * §7.3 — Choice chip yang secara eksplisit diberi warna status oleh spesifikasi form
   * mempertahankan warna status tersebut; selected state diterapkan tanpa menghilangkan
   * makna warna status.
   *
   * When provided, this Tailwind class string is applied to the chip regardless of
   * selected state, while the selected indicator is layered via a ring/outline so
   * that the status colour remains visible.
   *
   * Example: statusColor="bg-danger/10 text-danger border-danger/30"
   */
  statusColor?: string;
  children: React.ReactNode;
}

/**
 * A single choice chip for screening form field answers.
 *
 * §7.3 — Choice chips wajib:
 *   - berbentuk kapsul             → rounded-full
 *   - diklik/dipilih → abu-abu tua → bg-gray-600 text-white
 *   - tidak dipilih → putih/normal → bg-white border
 *
 * Chips with a `statusColor` prop retain their status colour when selected;
 * a ring is added to signal the selected state without removing status meaning.
 */
const ChoiceChip = React.forwardRef<HTMLButtonElement, ChoiceChipProps>(
  ({ className, selected, onToggle, statusColor, children, ...props }, ref) => {
    const hasStatusColor = Boolean(statusColor);

    return (
      <button
        ref={ref}
        type="button"
        role="checkbox"
        data-choice-chip
        aria-checked={selected}
        onClick={onToggle}
        className={cn(
          // Capsule shape (§7.3)
          'inline-flex items-center justify-center rounded-full px-3 py-1.5',
          // Uniform sizing & alignment
          'w-full h-full min-h-8 text-center leading-snug',
          // Typography
          'text-xs font-medium',
          // Transition
          'transition-colors duration-150',
          // Focus
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
          // Disabled
          'disabled:cursor-not-allowed disabled:opacity-50',

          // ---------------------------------------------------------------
          // State: no status colour (standard chip) — §7.3
          // ---------------------------------------------------------------
          !hasStatusColor && !selected && 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50',
          !hasStatusColor && selected && 'bg-gray-600 text-white border border-gray-600',

          // ---------------------------------------------------------------
          // State: with status colour — §7.3
          // Status colour is preserved; selected state shown via ring without offset artifact.
          // ---------------------------------------------------------------
          hasStatusColor && statusColor,
          hasStatusColor && selected && 'ring-2 ring-gray-600',

          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  },
);
ChoiceChip.displayName = 'ChoiceChip';

// ---------------------------------------------------------------------------
// ChoiceChipGroup
// ---------------------------------------------------------------------------

export interface ChoiceChipGroupProps extends React.ComponentProps<'div'> {
  /** Accessible label for the chip group (e.g. the question text). */
  label?: string;
  children: React.ReactNode;
}

/**
 * Wrapper for a group of ChoiceChips placed below a field question (§7.3).
 * Automatically applies an intelligent, responsive grid layout based on child count
 * so that options are symmetrical, equal in size, and cleanly aligned across
 * desktop, tablet, and mobile devices.
 */
const ChoiceChipGroup = React.forwardRef<HTMLDivElement, ChoiceChipGroupProps>(
  ({ className, label, children, ...props }, ref) => {
    const validChildren = React.Children.toArray(children).filter(Boolean);
    const childCount = validChildren.length;

    const isExplicitCol = Boolean(
      className && (className.includes('flex-col') || className.includes('col-'))
    );

    let layoutClass = 'grid gap-2 w-full';
    if (isExplicitCol) {
      layoutClass = 'flex flex-col gap-2 w-full items-stretch';
    } else {
      switch (childCount) {
        case 0:
          layoutClass = 'flex flex-wrap gap-2 w-full';
          break;
        case 1:
          layoutClass = 'grid grid-cols-1 gap-2 w-full';
          break;
        case 2:
          layoutClass = 'grid grid-cols-2 gap-2 w-full';
          break;
        case 3:
          layoutClass = 'grid grid-cols-3 gap-2 w-full';
          break;
        case 4:
          layoutClass = 'grid grid-cols-2 md:grid-cols-4 gap-2 w-full';
          break;
        case 5:
          layoutClass = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 w-full';
          break;
        case 6:
          layoutClass = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 w-full';
          break;
        default:
          // childCount >= 7 (e.g. multi-select diseases/symptoms)
          layoutClass = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 w-full';
          break;
      }
    }

    const sanitizedClassName = className
      ? className.replace(/\bitems-start\b/g, 'items-stretch').replace(/\bflex-wrap\b/g, '').trim()
      : undefined;

    return (
      <div
        ref={ref}
        role="group"
        data-choice-chip-group
        aria-label={label}
        className={cn(layoutClass, sanitizedClassName)}
        {...props}
      >
        {children}
      </div>
    );
  },
);
ChoiceChipGroup.displayName = 'ChoiceChipGroup';

export { ChoiceChip, ChoiceChipGroup };
