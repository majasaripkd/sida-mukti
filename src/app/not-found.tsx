import Link from "next/link";
import { FileQuestion, Home, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-gray-100/90 bg-white p-6 sm:p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-green-100 bg-green-50 text-green-600">
          <FileQuestion className="h-6 w-6" aria-hidden="true" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-wider text-green-700">
          404
        </p>

        <h1 className="mt-1 text-lg sm:text-xl font-bold text-gray-900 leading-tight">
          Halaman Tidak Ditemukan
        </h1>

        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-gray-500">
          Alamat halaman yang Anda buka tidak tersedia atau telah dipindahkan.
          Silakan kembali ke Beranda SIPM Posyandu Sida Mukti.
        </p>

        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
          <Button asChild className="w-full sm:w-auto gap-1.5">
            <Link href="/" id="not-found-home-link">
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Beranda</span>
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            className="w-full sm:w-auto gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300"
          >
            <Link href="/login" id="not-found-login-link">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Masuk ke Sistem</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
