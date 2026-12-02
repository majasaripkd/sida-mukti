"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  headerRight?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  panelKey?: React.Key;
  panelAnimationClassName?: string;
  hideCloseButton?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEsc?: boolean;
}

const sizeClasses: Record<string, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

/**
 * Modal — §18.1
 *
 * - Berada di tengah layar (fixed inset-0 flex items-center justify-center)
 * - Overlay semi-transparan (bg-black/50 backdrop-blur-sm)
 * - Aksi yang jelas (judul + tombol tutup + tombol Esc)
 * - Dapat ditutup dengan tombol Esc
 * - Dirender via createPortal ke document.body agar tidak terperangkap dalam
 *   containing block CSS transform/animation parent (misal op-slide-fade).
 *
 * §18.4: Easing ease-in-out pada transisi masuk/keluar
 * §19.2: Slide + Fade entrance animation (operasional)
 */
// Melacak jumlah modal yang terbuka secara global agar multi-modal / sibling-modal
// tidak saling menimpa atau membatalkan kunci scroll body sebelum semua modal ditutup.
let activeModalCount = 0;
let originalOverflow = "";

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  headerRight,
  size,
  children,
  footer,
  className,
  panelKey,
  panelAnimationClassName,
  hideCloseButton = false,
  closeOnBackdropClick = true,
  closeOnEsc = true,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // §18.1: tutup dengan Esc
      if (closeOnEsc && e.key === "Escape") {
        onCloseRef.current();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    activeModalCount++;
    if (activeModalCount === 1) {
      originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      activeModalCount = Math.max(0, activeModalCount - 1);
      if (activeModalCount === 0) {
        document.body.style.overflow = originalOverflow;
      }
    };
  }, [isOpen, closeOnEsc]);

  if (!mounted || !isOpen) return null;

  const maxWidthClass = size ? (sizeClasses[size] || size) : "max-w-lg";
  const panelAnimationClass =
    panelAnimationClassName ?? "animate-in fade-in zoom-in-95 duration-200 ease-in-out";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      aria-modal="true"
      role="dialog"
    >
      {/* §18.1 Overlay semi-transparan */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-md transition-opacity duration-300 ease-in-out"
        onClick={closeOnBackdropClick ? onClose : undefined}
        aria-hidden="true"
      />

      {/* §18.1 Modal Content — center screen */}
      {/* §19.2 Slide + Fade entrance */}
      <div
        key={panelKey}
        ref={modalRef}
        className={cn(
          "relative z-50 flex flex-col w-full max-h-[90vh] rounded-2xl bg-white p-6 shadow-2xl",
          maxWidthClass,
          // §18.4 ease-in-out + §19.2 slide+fade
          panelAnimationClass,
          className
        )}
        role="dialog"
        aria-modal="true"
      >
        {(title || description || headerRight || !hideCloseButton) && (
          <div
            className={cn(
              "mb-4 border-b pb-4 shrink-0 grid items-start gap-x-3 gap-y-2",
              headerRight
                ? "grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_auto]"
                : "grid-cols-[1fr_auto]"
            )}
          >
            <div className="col-start-1 row-start-1 min-w-0">
              {title && <div className="text-xl font-bold text-gray-900">{title}</div>}
            </div>

            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  "row-start-1 justify-self-end sm:self-center",
                  headerRight ? "col-start-2 sm:col-start-3" : "col-start-2",
                  "rounded-full p-2 text-gray-500",
                  "transition-all duration-300 ease-in-out",
                  "hover:bg-gray-100 hover:text-gray-900",
                  "focus:outline-none focus:ring-2 focus:ring-primary",
                  "active:scale-95"
                )}
                aria-label="Tutup modal"
              >
                <X className="h-5 w-5" />
              </button>
            )}

            {description && (
              <div className="col-span-2 sm:col-span-1 sm:col-start-1 sm:row-start-2 text-xs text-gray-500">
                {description}
              </div>
            )}

            {headerRight && (
              <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:self-center flex justify-end items-center">
                {headerRight}
              </div>
            )}
          </div>
        )}
        <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0 px-1 pb-1.5">{children}</div>
        {footer && (
          <div className="mt-4 border-t pt-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

