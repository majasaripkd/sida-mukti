"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({
  error,
  reset,
}: Readonly<GlobalErrorProps>) {
  useEffect(() => {
    console.error("[GlobalErrorBoundary]", {
      digest: error.digest ?? null,
    });
  }, [error]);

  return (
    <html lang="id" style={{ colorScheme: "light" }}>
      <body className="min-h-screen bg-gray-50 font-sans text-gray-900 antialiased">
        <main className="flex min-h-screen w-full items-center justify-center px-4 py-10">
          <div
            role="alert"
            className="w-full max-w-md rounded-2xl border border-gray-100/90 bg-white p-6 sm:p-8 text-center shadow-sm"
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-100 bg-red-50 text-red-600">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-gray-900 leading-tight">
              Terjadi Gangguan Sistem
            </h1>

            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-gray-500">
              Aplikasi mengalami kendala sementara. Silakan coba muat ulang
              halaman atau kembali ke Beranda.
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
              <button
                type="button"
                id="global-error-retry-btn"
                onClick={() => reset()}
                className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-green-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>

              <Link
                href="/"
                id="global-error-home-link"
                className="inline-flex h-10 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:border-green-300 hover:text-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                <span>Kembali ke Beranda</span>
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
