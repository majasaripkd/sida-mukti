import * as React from 'react';

import { cn } from '@/lib/utils';

export interface HelperTextProps extends React.ComponentProps<'p'> {
  children: React.ReactNode;
}

/**
 * Helper Text for screening form fields.
 *
 * §7.1 — Helper text pada form skrining wajib:
 *   - berukuran kecil       → text-xs
 *   - menggunakan warna abu-abu → text-muted-foreground
 *   - menggunakan gaya huruf italic → italic
 *
 * Istilah "Helper Text" (kapitalisasi judul) adalah istilah komponen dokumentasi/UI;
 * kapitalisasi tidak menjadi bagian dari business rule (§7.1).
 */
const HelperText = React.forwardRef<HTMLParagraphElement, HelperTextProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <p
        ref={ref}
        className={cn(
          'text-[10px] leading-snug italic text-muted-foreground',
          className,
        )}
        {...props}
      >
        {children}
      </p>
    );
  },
);
HelperText.displayName = 'HelperText';

export { HelperText };
