"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface MejaPendaftaranErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function MejaPendaftaranError({
  error,
  reset,
}: Readonly<MejaPendaftaranErrorProps>) {
  useEffect(() => {
    console.error("[MejaPendaftaranErrorBoundary]", {
      digest: error.digest ?? null,
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4 py-10">
      <div
        role="alert"
        className="w-full max-w-md rounded-2xl border border-gray-100/90 bg-white p-6 sm:p-8 text-center shadow-sm"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-100 bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="text-lg sm:text-xl font-bold text-gray-900 leading-tight">
          Halaman Tidak Dapat Dimuat
        </h1>

        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-gray-500">
          Terjadi gangguan sementara saat memuat halaman ini. Silakan coba muat
          ulang atau kembali ke Dashboard.
        </p>

        {error.digest && (
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] text-gray-500">
            <span>Kode referensi:</span>
            <span className="font-mono font-semibold text-gray-700">
              {error.digest}
            </span>
          </p>
        )}

        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
          <Button
            type="button"
            id="pendaftaran-error-retry-btn"
            onClick={() => reset()}
            className="w-full sm:w-auto gap-1.5"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Coba Lagi</span>
          </Button>

          <Button
            asChild
            variant="outline"
            className="w-full sm:w-auto gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300"
          >
            <Link
              href="/meja-pendaftaran/dashboard"
              id="pendaftaran-error-dashboard-link"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Dashboard</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
