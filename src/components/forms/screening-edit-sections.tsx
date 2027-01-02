"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
import {
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
} from "@/lib/validations/k3-aks";
import {
  hitungImtK3,
  klasifikasiImtK3,
  hitungSkorPumaK3,
  getKategoriPumaK3,
} from "@/lib/validations/k3-dewasa-lansia";
import {
  SCREENING_FORM_SECTIONS,
  type FieldType,
  type FieldOption,
  type ScreeningFormFieldDef,
  type ScreeningFormSectionDef,
} from "@/lib/screening-form-definitions";

export {
  SCREENING_FORM_SECTIONS,
  type FieldType,
  type FieldOption,
  type ScreeningFormFieldDef,
  type ScreeningFormSectionDef,
};
// Format tanggal ISO string ke format YYYY-MM-DD untuk input date HTML
function formatDateForDateInput(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") {
    if (val.length >= 10 && val.includes("-")) {
      return val.slice(0, 10);
    }
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(val);
  }
  return "";
}

// Normalisasi pengecekan boolean/nilai aktif
function isOptionSelected(currentVal: unknown, optVal: unknown): boolean {
  if (currentVal === optVal) return true;
  if (typeof optVal === "number") {
    return Number(currentVal) === optVal;
  }
  if (typeof optVal === "boolean") {
    if (optVal === true) return currentVal === true || currentVal === "Ya" || currentVal === 1;
    if (optVal === false) return currentVal === false || currentVal === "Tidak" || currentVal === 0;
  }
  if (typeof optVal === "string") {
    if (currentVal === true && optVal === "Ya") return true;
    if (currentVal === false && optVal === "Tidak") return true;
    return String(currentVal ?? "") === optVal;
  }
  return false;
}

export interface ScreeningEditSectionsProps {
  formName: string;
  formFields: Record<string, unknown>;
  onFieldChange?: (key: string, value: unknown, extraUpdates?: Record<string, unknown>) => void;
  lockedKeys?: Set<string>;
  readOnly?: boolean;
}

export function ScreeningEditSections({
  formName,
  formFields,
  onFieldChange,
  lockedKeys = new Set(),
  readOnly = false,
}: ScreeningEditSectionsProps) {
  const sections = SCREENING_FORM_SECTIONS[formName];

  // Helper untuk melakukan kalkulasi / sinkronisasi otomatis antar field
  const handleValueChange = (
    key: string,
    val: unknown,
    fieldDef?: ScreeningFormFieldDef
  ) => {
    if (
      readOnly ||
      !onFieldChange ||
      Boolean(fieldDef?.disabled) ||
      Boolean(fieldDef?.readOnly) ||
      lockedKeys.has(key) ||
      key === "waktu_ke_posyandu"
    ) {
      return;
    }
    const extraUpdates: Record<string, unknown> = {};

    // 1. Sinkronisasi alias jika field memiliki aliasKeys
    if (fieldDef?.aliasKeys) {
      for (const alias of fieldDef.aliasKeys) {
        extraUpdates[alias] = val;
      }
    }

    // 2. Sinkronisasi Form Kesehatan Jiwa
    if (formName === "Form Kesehatan Jiwa") {
      if (key.startsWith("q")) {
        const nextAnswers: Record<string, number> = {
          ...((formFields.jawaban_pertanyaan as Record<string, number>) || {}),
        };
        for (let i = 1; i <= 18; i++) {
          const qk = `q${i}`;
          if (qk === key) {
            nextAnswers[qk] = val as number;
          } else {
            nextAnswers[qk] = Number(formFields[qk] ?? 0);
          }
        }
        let totalYa = 0;
        for (let i = 1; i <= 18; i++) {
          if (nextAnswers[`q${i}`] === 1) totalYa++;
        }
        const isQ15Ya = nextAnswers["q15"] === 1;
        let labelSkor = `<=5`;
        if (totalYa >= 6) {
          labelSkor = `>=6`;
        } else if (isQ15Ya) {
          labelSkor = `<=5 (Kritis)`;
        }
        extraUpdates.skor = totalYa;
        extraUpdates.label_skor = labelSkor;
        extraUpdates.jawaban_pertanyaan = nextAnswers;
      }
    }

    // 3. Sinkronisasi Form Dewasa/Lansia (IMT & Tekanan Darah)
    if (formName === "Form Dewasa/Lansia") {
      if (key === "berat_badan" || key === "tinggi_badan") {
        const bb = key === "berat_badan" ? Number(val) : Number(formFields.berat_badan);
        const tb = key === "tinggi_badan" ? Number(val) : Number(formFields.tinggi_badan);
        if (bb > 1 && tb > 20) {
          const imt = hitungImtK3(bb, tb);
          if (imt !== null) {
            extraUpdates.imt = imt;
            extraUpdates.imt_klasifikasi = klasifikasiImtK3(imt);
          }
        }
      }

      if (key.startsWith("puma_")) {
        const pumaParams = {
          jenisKelamin: (formFields.puma_jenis_kelamin || formFields.jenis_kelamin) as string | null,
          usia: (formFields.puma_usia || formFields.usia) as number | string | null,
          merokok: (key === "puma_merokok" ? val : formFields.puma_merokok) as string | null,
          napasPendek: (key === "puma_napas_pendek" ? val : formFields.puma_napas_pendek) as string | null,
          dahak: (key === "puma_dahak" ? val : formFields.puma_dahak) as string | null,
          batuk: (key === "puma_batuk" ? val : formFields.puma_batuk) as string | null,
          spirometri: (key === "puma_spirometri" ? val : formFields.puma_spirometri) as string | null,
        };
        const skorPuma = hitungSkorPumaK3(pumaParams);
        if (skorPuma !== null) {
          extraUpdates.skor_puma = skorPuma;
          extraUpdates.puma_kategori = getKategoriPumaK3(skorPuma);
        }
      }
    }

    // 4. Sinkronisasi Form AKS
    if (formName === "Form AKS") {
      const updatedMock = { ...formFields, [key]: val };
      const totalSkor = hitungTotalSkorAks(updatedMock);
      if (totalSkor !== null) {
        extraUpdates.total_skor = totalSkor;
        const tingkat = hitungTingkatKetergantunganAks(totalSkor);
        if (tingkat) {
          extraUpdates.tingkat_ketergantungan = tingkat;
        }
      }
    }

    // 5. Sinkronisasi Form Ibu Hamil / Nifas (LiLA -> KEK)
    if (formName === "Form Ibu Hamil" || formName === "Form Ibu Nifas/Menyusui") {
      if (key === "lila") {
        const lilaNum = Number(val);
        if (!isNaN(lilaNum) && lilaNum > 0) {
          extraUpdates.kek = lilaNum < 23.5 ? "< 23.5 cm" : "≥ 23.5 cm";
        }
      }
    }

    onFieldChange?.(key, val, extraUpdates);
  };

  if (!sections) {
    // Fallback jika nama form tidak cocok secara spesifik
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
          <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            Parameter Skrining
          </h4>
          {Object.entries(formFields).map(([key, val]) => {
            if (lockedKeys.has(key)) return null;
            return (
              <div
                key={key}
                className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between py-1.5 border-b border-gray-50 last:border-none"
              >
                <label htmlFor={`field-${key}`} className="text-xs font-medium text-gray-700 sm:w-1/2">
                  {key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </label>
                <div className="sm:w-1/2">
                  <Input
                    id={`field-${key}`}
                    type="text"
                    disabled={readOnly}
                    readOnly={readOnly}
                    value={val === null || val === undefined || val === "" ? (readOnly ? "-" : "") : String(val)}
                    onChange={(e) => {
                      if (readOnly) return;
                      onFieldChange?.(key, e.target.value);
                    }}
                    className={`h-8 !text-xs md:!text-xs font-sans ${readOnly ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {sections.map((section, secIdx) => {
        return (
          <div
            key={secIdx}
            className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden"
          >
            {/* Header Section dengan Badge Section (Opsi 1: Hanya Badge [Section X], teks judul dihilangkan agar ramping & hemat ruang) */}
            <div className="bg-gradient-to-r from-gray-50 to-gray-100/60 px-3.5 py-1.5 sm:px-4 sm:py-2 border-b border-gray-100 flex items-center justify-between">
              <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-600/20">
                {section.sectionBadge}
              </span>
            </div>

            {section.description && (
              <div className="bg-emerald-50/40 px-3.5 py-1.5 sm:px-4 sm:py-2 border-b border-gray-100 text-[10px] text-gray-600 leading-relaxed">
                {section.description}
              </div>
            )}

            {/* Daftar Pertanyaan & Kolom Isian */}
            <div className="p-3.5 sm:p-4 space-y-3.5 divide-y divide-gray-100">
              {section.fields.map((field) => {
                // Evaluasi ketergantungan (dependsOn)
                if (field.dependsOn) {
                  const parentVal = formFields[field.dependsOn.key];
                  if (parentVal !== field.dependsOn.value) {
                    return null;
                  }
                }

                let currentVal = formFields[field.key];
                if ((currentVal === undefined || currentVal === null || currentVal === "") && field.aliasKeys) {
                  for (const ak of field.aliasKeys) {
                    if (formFields[ak] !== undefined && formFields[ak] !== null && formFields[ak] !== "") {
                      currentVal = formFields[ak];
                      break;
                    }
                  }
                }

                const isFieldDisabled =
                  readOnly ||
                  Boolean(field.disabled) ||
                  Boolean(field.readOnly) ||
                  lockedKeys.has(field.key) ||
                  field.key === "waktu_ke_posyandu";

                return (
                  <div key={field.key} className="pt-3.5 first:pt-0">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      {/* Label Pertanyaan Lengkap */}
                      <div className="sm:w-7/12 pr-2">
                        <label
                          htmlFor={`field-${field.key}`}
                          className="text-xs font-medium text-gray-800 block leading-relaxed"
                        >
                          {field.label}
                        </label>
                        {field.helperText && (
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-normal">
                            {field.helperText}
                          </p>
                        )}
                      </div>

                      {/* Kolom Isian Sesuai Tipe Input */}
                      <div className="sm:w-5/12">
                        {/* 1. Tipe Input Radio / Choice Buttons */}
                        {field.type === "radio" && field.options && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {field.options.map((opt, optIdx) => {
                              const isSelected = isOptionSelected(currentVal, opt.value);
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={isFieldDisabled}
                                  onClick={() => !isFieldDisabled && handleValueChange(field.key, opt.value, field)}
                                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold font-sans transition-all border ${isSelected
                                    ? opt.value === 1 || opt.value === "Ya" || opt.value === "Lengkap" || opt.value === "Setiap Hari"
                                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                      : "bg-gray-800 text-white border-gray-800 shadow-xs"
                                    : isFieldDisabled
                                      ? "bg-gray-50 text-gray-400 border-gray-200 opacity-60 cursor-not-allowed"
                                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300"
                                    }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* 2. Tipe Input Dropdown Select */}
                        {field.type === "select" && field.options && (
                          isFieldDisabled ? (
                            <div className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-900 min-h-[32px] flex items-center font-sans">
                              {field.options.find((opt) => String(opt.value) === String(currentVal))?.label ||
                                (currentVal !== null && currentVal !== undefined && currentVal !== ""
                                  ? String(currentVal)
                                  : "-")}
                            </div>
                          ) : (
                            <select
                              id={`field-${field.key}`}
                              value={currentVal === null || currentVal === undefined ? "" : String(currentVal)}
                              onChange={(e) => handleValueChange(field.key, e.target.value, field)}
                              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-800 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-normal font-sans"
                            >
                              <option value="">-- Pilih Opsi --</option>
                              {field.options.map((opt, optIdx) => (
                                <option key={optIdx} value={String(opt.value)}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )
                        )}

                        {/* 3. Tipe Input Number */}
                        {field.type === "number" && (
                          <div className="relative flex items-center">
                            <Input
                              id={`field-${field.key}`}
                              type={isFieldDisabled ? "text" : "number"}
                              disabled={isFieldDisabled}
                              readOnly={isFieldDisabled}
                              step={field.step || "any"}
                              value={
                                currentVal === null || currentVal === undefined || currentVal === ""
                                  ? isFieldDisabled ? "-" : ""
                                  : String(currentVal)
                              }
                              onChange={(e) => {
                                if (isFieldDisabled) return;
                                const v = e.target.value;
                                handleValueChange(
                                  field.key,
                                  v === "" ? null : Number(v),
                                  field
                                );
                              }}
                              className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""} ${field.suffix ? "pr-12" : ""}`}
                              placeholder={field.placeholder || "0"}
                            />
                            {field.suffix && (
                              <span className="absolute right-2.5 text-xs font-medium text-gray-400 pointer-events-none font-sans">
                                {field.suffix}
                              </span>
                            )}
                          </div>
                        )}

                        {/* 4. Tipe Input Date */}
                        {field.type === "date" && (
                          <Input
                            id={`field-${field.key}`}
                            type={readOnly ? "text" : "date"}
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              readOnly
                                ? currentVal ? formatToDMY(String(currentVal)) : "-"
                                : formatDateForDateInput(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed opacity-90" : ""}`}
                          />
                        )}

                        {/* 5. Tipe Input Textarea */}
                        {field.type === "textarea" && (
                          <Textarea
                            id={`field-${field.key}`}
                            rows={2}
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              currentVal === null || currentVal === undefined || currentVal === ""
                                ? isFieldDisabled ? "-" : ""
                                : String(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            placeholder={field.placeholder || "Tuliskan keterangan..."}
                            className={`min-h-[64px] !text-xs md:!text-xs font-sans ${isFieldDisabled ? "resize-none bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : "resize-y"}`}
                          />
                        )}

                        {/* 6. Tipe Input Text Biasa */}
                        {field.type === "text" && (
                          <Input
                            id={`field-${field.key}`}
                            type="text"
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              currentVal === null || currentVal === undefined || currentVal === ""
                                ? isFieldDisabled ? "-" : ""
                                : String(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            placeholder={field.placeholder}
                            className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""}`}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
