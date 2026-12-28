"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Upload } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { ImportWargaModal } from "./import-warga-modal";

interface ImportWargaContainerProps {
  title?: string;
}

export function ImportWargaContainer({
  title = "Import Warga",
}: Readonly<ImportWargaContainerProps>) {
  const [hasUnsavedData, setHasUnsavedData] = useState(false);

  // Peringatan saat menutup tab / refresh browser ketika file sudah divalidasi tetapi belum disimpan
  useEffect(() => {
    if (!hasUnsavedData) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedData]);

  // Peringatan saat berpindah halaman internal melalui tautan ketika file sudah divalidasi tetapi belum disimpan
  useEffect(() => {
    if (!hasUnsavedData) return;

    const handleDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.hasAttribute("download") || anchor.target === "_blank") return;

      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref || rawHref.startsWith("#")) return;

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (
          nextUrl.pathname === window.location.pathname &&
          nextUrl.search === window.location.search
        ) {
          return;
        }
      } catch {
        return;
      }

      const confirmed = window.confirm(
        "Berkas Excel sudah divalidasi namun belum disimpan ke database. Yakin ingin meninggalkan halaman ini?",
      );
      if (!confirmed) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [hasUnsavedData]);

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5 pb-8">
        <MenuHeaderCard
          icon={Upload}
          title="Import Warga"
          description="Unggah berkas Excel (.xlsx) untuk menambahkan data warga secara massal dengan validasi menyeluruh."
        />

        {hasUnsavedData && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 shadow-sm"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Belum disimpan:</strong> Berkas Excel Anda sudah divalidasi, tetapi data belum disimpan ke database. Pastikan menekan tombol <strong>Import Data</strong> sebelum meninggalkan halaman ini.
            </p>
          </div>
        )}

        <ImportWargaModal
          variant="page"
          isOpen={true}
          onDirtyStateChange={setHasUnsavedData}
        />
      </div>
    </MenuPage>
  );
}
