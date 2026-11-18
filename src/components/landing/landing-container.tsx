import * as React from "react";
import { cn } from "@/lib/utils";

export interface LandingContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: React.ElementType;
}

/**
 * LandingContainer — §1.2 Ketentuan Container Terpusat
 *
 * Persyaratan:
 * 1. Seluruh section Landing Page wajib menggunakan container terpusat (centered container).
 * 2. Lebar maksimum 1280px (max-w-7xl).
 * 3. Posisi horizontal di tengah viewport menggunakan margin horizontal otomatis (mx-auto).
 * 4. Responsive padding horizontal sebesar 1.5rem–2rem (24px–32px) (px-6 sm:px-8)
 *    agar konten tidak menempel pada tepi layar Mobile.
 */
export const LandingContainer = React.forwardRef<HTMLDivElement, LandingContainerProps>(
  ({ as: Component = "div", className, children, ...props }, ref) => {
    return (
      <Component
        ref={ref}
        className={cn("mx-auto w-full max-w-7xl px-6 sm:px-8", className)}
        {...props}
      >
        {children}
      </Component>
    );
  }
);

LandingContainer.displayName = "LandingContainer";
