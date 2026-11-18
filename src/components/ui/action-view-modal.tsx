"use client";

import React from "react";
import { Modal } from "./modal";

export interface FieldData {
  label: string;
  value: React.ReactNode;
}

interface ActionViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  data: FieldData[];
}

export function ActionViewModal({
  isOpen,
  onClose,
  title = "Detail Data",
  data,
}: ActionViewModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="flex flex-col space-y-3">
        {data.map((field, index) => (
          <div key={index} className="flex flex-col sm:flex-row sm:justify-between border-b border-gray-100 pb-2 last:border-0 last:pb-0">
            <span className="text-sm font-medium text-gray-500 sm:w-1/3">
              {field.label}
            </span>
            <span className="text-sm font-semibold text-gray-900 sm:w-2/3 sm:text-right">
              {field.value === null || field.value === undefined || field.value === ""
                ? "-"
                : field.value}
            </span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
