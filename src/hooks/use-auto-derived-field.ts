"use client";

import { useEffect, useRef, useState } from "react";

/**
 * State contract for an automatic screening conclusion derived from a trigger
 * field. A changed trigger cancels any prior manual override, locks the result
 * again, and recalculates it from the new trigger value.
 */
export function useAutoDerivedField<TValue, TTrigger>(
  triggerValue: TTrigger,
  deriveValue: (triggerValue: TTrigger) => TValue,
) {
  const [value, setValue] = useState<TValue>(() => deriveValue(triggerValue));
  const [isOverridden, setIsOverridden] = useState(false);
  const previousTrigger = useRef(triggerValue);

  useEffect(() => {
    if (Object.is(previousTrigger.current, triggerValue)) {
      return;
    }

    previousTrigger.current = triggerValue;
    setIsOverridden(false);
    setValue(deriveValue(triggerValue));
  }, [deriveValue, triggerValue]);

  return {
    isOverridden,
    resetToAutomatic: () => {
      setIsOverridden(false);
      setValue(deriveValue(triggerValue));
    },
    setManualValue: (nextValue: TValue) => {
      setIsOverridden(true);
      setValue(nextValue);
    },
    value,
  };
}