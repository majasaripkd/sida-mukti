"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { revealStyle } from "./stagger";

/** A screening card may only use its ordinal section label. */
export type SectionTitle = "Identitas" | "Rujukan" | "Kesimpulan" | `Section ${number}`;

function getSectionOrdinalDelay(title: SectionTitle): number {
  if (title === "Identitas") return 55;
  const match = /^Section (\d+)$/.exec(title);
  if (match) {
    const order = Math.max(1, Number(match[1]));
    return 55 + Math.min(order, 7) * 45;
  }
  if (title === "Rujukan") return 280;
  if (title === "Kesimpulan") return 315;
  return 90;
}

export interface FormSectionProps extends React.ComponentProps<"section"> {
  /** The canonical, ordinal label shown in the card header. */
  title: SectionTitle;
  /**
   * Visual separator for the fields in this section. It does not influence
   * validation, eligibility, or the persisted screening payload.
   */
  separator?: "divider" | "bullet";
  children?: React.ReactNode;
}

/**
 * A responsive screening-form section. All sections start expanded and can be
 * collapsed independently without unmounting their inputs or altering values.
 */
const FormSection = React.forwardRef<HTMLElement, FormSectionProps>(
  ({ className, title, separator = "divider", children, style, ...props }, ref) => {
    const [isExpanded, setIsExpanded] = React.useState(true);
    const headingId = React.useId();

    return (
      <section
        ref={ref}
        aria-labelledby={headingId}
        data-auto-resize="true"
        data-section-title={title}
        style={{
          ...revealStyle(getSectionOrdinalDelay(title)),
          ...style,
        }}
        className={cn(
          "op-reveal screening-form-scope h-auto w-full rounded-lg border bg-white transition-[border-color,box-shadow] duration-200",
          className
        )}
        {...props}
      >
        <div
          className={cn(
            "relative flex min-h-12 cursor-pointer select-none items-center px-4 py-3",
            isExpanded && "border-b",
          )}
          onClick={() => setIsExpanded((current) => !current)}
        >
          <h3 id={headingId} className="text-sm font-semibold text-foreground">
            {title}
          </h3>
          <button
            type="button"
            className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${title}`}
            aria-controls={`${headingId}-content`}
            aria-expanded={isExpanded}
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded((current) => !current);
            }}
          >
            <ChevronDown
              aria-hidden="true"
              className={cn("size-5 transition-transform", !isExpanded && "-rotate-90")}
            />
          </button>
        </div>

        <div
          id={`${headingId}-content`}
          hidden={!isExpanded}
          data-separator={separator}
          className={cn(
            !isExpanded ? "hidden" : "flex flex-col",
            separator === "divider" && "[&>*+*]:border-t [&>*+*]:border-border",
            separator === "bullet" && "[&>*]:flex [&>*]:gap-3",
          )}
        >
          {children}
        </div>
      </section>
    );
  },
);
FormSection.displayName = "FormSection";

export interface FormFieldProps extends React.ComponentProps<"div"> {
  children: React.ReactNode;
}

const FormField = React.forwardRef<HTMLDivElement, FormFieldProps>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn("px-4 py-3", className)} {...props}>
      {children}
    </div>
  ),
);
FormField.displayName = "FormField";

function FormFieldBullet() {
  return <span aria-hidden="true" className="mt-[0.3rem] size-2 shrink-0 rounded-full bg-primary" />;
}

export { FormSection, FormField, FormFieldBullet };