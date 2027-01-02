"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
} from "lucide-react";

import {
  loginCredentialsSchema,
  type LoginCredentials,
} from "@/lib/validations/schema";
import { loginAction } from "@/server/actions";

function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl");

  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginCredentials>({
    defaultValues: {
      email_modul: "",
      password: "",
    },
    mode: "onTouched",
  });

  const isLoading = isSubmitting || isPending;

  const onSubmit = (values: LoginCredentials) => {
    setErrorMessage(null);

    // Pastikan pemangkasan spasi di awal dan akhir sebelum validasi
    const cleanValues: LoginCredentials = {
      ...values,
      email_modul: values.email_modul ? values.email_modul.trim() : "",
    };

    // Validasi Zod pada client sebelum kirim ke server (§2.5)
    const validation = loginCredentialsSchema.safeParse(cleanValues);
    if (!validation.success) {
      const firstIssue = validation.error.issues[0]?.message;
      setErrorMessage(
        firstIssue ??
        "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
      );
      return;
    }

    startTransition(async () => {
      try {
        const result = await loginAction(validation.data, callbackUrl);

        if (!result.success) {
          // Pesan kesalahan non-sensitif (§11.3)
          setErrorMessage(
            result.error ??
            "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
          );
          return;
        }

        // Pengalihan otomatis ke modul tujuan tanpa pemilihan manual (§12.1, §12.2, §15)
        if (
          result.redirectTo &&
          result.redirectTo.startsWith("/") &&
          !result.redirectTo.startsWith("//") &&
          !result.redirectTo.includes("\\")
        ) {
          window.location.href = result.redirectTo;
        }
      } catch {
        setErrorMessage(
          "Terjadi kesalahan saat memproses login. Silakan periksa kembali data Anda.",
        );
      }
    });
  };

  // Register email dengan auto-trimming pada form state
  const emailRegister = register("email_modul", {
    required: "Email modul wajib diisi.",
    setValueAs: (value: string) => (typeof value === "string" ? value.trim() : value),
    pattern: {
      value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      message: "Format email tidak valid.",
    },
  });

  // Handler submit: pembersihan spasi tepat sebelum validasi pola dijalankan saat tombol "Masuk" ditekan
  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const emailInput = document.getElementById("email_modul") as HTMLInputElement | null;
    if (emailInput) {
      const trimmed = emailInput.value.trim();
      if (emailInput.value !== trimmed) {
        emailInput.value = trimmed;
      }
    }
    const currentEmail = getValues("email_modul");
    if (typeof currentEmail === "string") {
      setValue("email_modul", currentEmail.trim());
    }
    return handleSubmit(onSubmit)(e);
  };

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-100/90 p-4 sm:p-6 lg:p-10 font-sans">
      {/* Background ambient lighting for Soft Glassmorphism depth (§2.3, §2.6) */}
      <div
        className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-green-400/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[600px] w-[600px] rounded-full bg-emerald-500/10 blur-[120px]"
        aria-hidden="true"
      />

      {/* Main Glassmorphism Card Container (§2.2, §2.3, §2.3.1, §2.6 03.md) */}
      {/* Parameter Glassmorphism: Warna dasar #FFFFFF, Opasitas 10%–40% (bg-white/35), Blur 16px–24px (backdrop-blur-[20px]), Border putih 1px opasitas 30%–50% (border-white/40) */}
      <div className="relative w-full max-w-4xl overflow-hidden rounded-3xl border border-white/40 bg-white/35 shadow-2xl shadow-emerald-950/15 backdrop-blur-[20px] transition-all duration-300 ease-in-out sm:max-w-5xl">
        <div className="flex flex-col md:grid md:grid-cols-12">
          {/* ─── Panel Branding (Left on Desktop, Top on Mobile) (§2.4, §3, §14.1, §14.2) ─── */}
          {/* Palet hijau daun segar konsisten dengan Landing Page */}
          <section className="relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-600 via-green-600 to-emerald-800 p-8 text-white sm:p-10 md:col-span-5 md:p-10 lg:p-12 text-center min-h-[260px] md:min-h-[500px]">
            {/* Layered Abstract Wave Graphics & Gradient Mesh (§3.4) */}
            <div
              className="pointer-events-none absolute inset-0 opacity-25"
              aria-hidden="true"
            >
              <svg
                className="h-full w-full"
                viewBox="0 0 400 600"
                preserveAspectRatio="none"
              >
                <defs>
                  <radialGradient id="branding-mesh" cx="20%" cy="30%" r="60%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#16a34a" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect width="400" height="600" fill="url(#branding-mesh)" />
                <path
                  d="M0,0 C140,90 190,260 90,380 C0,490 230,550 400,600 L400,0 Z"
                  fill="white"
                  fillOpacity="0.25"
                />
                <path
                  d="M0,160 C170,220 250,330 190,460 C130,570 310,590 400,600 L400,160 Z"
                  fill="white"
                  fillOpacity="0.18"
                />
              </svg>
            </div>

            {/* ─── Transisi Visual Antar Panel: Organik Dinamis (Cloud Shape + Liquid Curve) (§4.1, §4.2, §4.3) ─── */}
            {/* Desktop Transition Divider (Vertical Right Edge of Branding Panel) */}
            <svg
              className="pointer-events-none absolute -right-[1px] top-0 bottom-0 z-20 hidden h-full w-14 lg:w-16 md:block"
              viewBox="0 0 100 800"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="cloud-liquid-grad-1" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#059669" stopOpacity="0.45" />
                  <stop offset="50%" stopColor="#22c55e" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#16a34a" stopOpacity="0.4" />
                </linearGradient>
                <linearGradient id="cloud-liquid-grad-2" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#22c55e" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#15803d" stopOpacity="0.15" />
                </linearGradient>
              </defs>
              {/* Layer 1: Lapisan Gradasi Hijau Daun Segar (Cloud Shape + Liquid Curve) */}
              <path
                d="M45,0 C58,80 68,160 55,240 C46,320 60,400 52,480 C45,560 66,640 52,720 C42,760 56,780 48,800 L100,800 L100,0 Z"
                fill="url(#cloud-liquid-grad-1)"
              />
              {/* Layer 2: Transisi Berkesinambungan Gelombang Cair */}
              <path
                d="M60,0 C72,80 80,160 68,240 C58,320 72,400 66,480 C58,560 78,640 64,720 C55,760 68,780 60,800 L100,800 L100,0 Z"
                fill="url(#cloud-liquid-grad-2)"
              />
              {/* Layer 3: Kontur Organik Menyatu dengan Panel Authentication (berada di sisi kanan pembatas) */}
              <path
                d="M75,0 C85,80 92,160 80,240 C70,320 85,400 78,480 C70,560 90,640 75,720 C65,760 80,780 72,800 L100,800 L100,0 Z"
                fill="rgba(255, 255, 255, 0.95)"
              />
            </svg>

            {/* Mobile Transition Divider (Horizontal Bottom Edge of Branding Panel) */}
            <svg
              className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 h-8 w-full md:hidden sm:h-10"
              viewBox="0 0 800 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="mobile-cloud-liquid-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#059669" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#16a34a" stopOpacity="0.3" />
                </linearGradient>
              </defs>
              <path
                d="M0,35 C150,85 280,10 420,55 C560,95 680,25 800,60 L800,100 L0,100 Z"
                fill="url(#mobile-cloud-liquid-grad)"
              />
              <path
                d="M0,60 C120,25 240,80 380,45 C520,10 660,75 800,40 L800,100 L0,100 Z"
                fill="rgba(255, 255, 255, 0.95)"
              />
            </svg>

            {/* Visual Header Branding (§3.2) - Terpusat Vertikal & Horizontal */}
            <div className="relative z-10 flex flex-col items-center justify-center text-center">
              <div className="flex items-center justify-center gap-3.5 mb-4 sm:mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/95 p-1.5 shadow-md shadow-emerald-950/20 sm:h-14 sm:w-14">
                  <Image
                    src="/images/logo_posyandu.png"
                    alt="Logo Posyandu Sida Mukti"
                    width={44}
                    height={44}
                    className="h-auto w-auto object-contain"
                    priority
                  />
                </div>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/95 p-1.5 shadow-md shadow-emerald-950/20 sm:h-14 sm:w-14">
                  <Image
                    src="/images/logo_pemkab.png"
                    alt="Logo Pemkab Purbalingga"
                    width={44}
                    height={44}
                    className="h-auto w-auto object-contain"
                    priority
                  />
                </div>
              </div>

              <div>
                <span className="inline-block rounded-full bg-white/20 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-100 backdrop-blur-sm">
                  Aplikasi Pelayanan Posyandu
                </span>
                <h1 className="mt-2.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  SIPM
                </h1>
                <p className="mt-1 text-sm font-medium text-emerald-100 sm:text-base">
                  Posyandu Sida Mukti &bull; Desa Majasari
                </p>
              </div>
            </div>
          </section>

          {/* ─── Panel Authentication (Right on Desktop, Bottom on Mobile) (§5, §6, §7, §14.1, §14.2) ─── */}
          <section className="relative flex flex-col justify-between bg-white/95 p-6 sm:p-8 md:col-span-7 md:p-10 lg:p-12 md:min-h-[500px]">
            {/* Top Navigation: Kembali ke Beranda (§5.2) */}
            <div className="flex items-center justify-between">
              <Link
                id="login-back-to-home"
                href="/"
                className="group inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-emerald-700 transition-all duration-300 ease-in-out hover:bg-emerald-50 hover:text-emerald-800 sm:text-sm"
                aria-label="Kembali ke Beranda"
              >
                <ArrowLeft className="h-4 w-4 text-emerald-600 transition-transform duration-300 ease-in-out group-hover:-translate-x-1" />
                <span>Kembali ke Beranda</span>
              </Link>
            </div>

            {/* Authentication Form Section (§6.1) - Centered & Middle-Aligned */}
            <div className="my-auto py-6 sm:py-8">
              <div className="mx-auto w-full max-w-sm sm:max-w-md">
                <div className="mb-6 text-center">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                    Masuk ke Sistem
                  </h2>
                </div>

                {/* Error Alert (§11.3) */}
                {errorMessage && (
                  <div
                    id="login-error-alert"
                    className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 animate-in fade-in slide-in-from-top-1 duration-300 ease-in-out text-left"
                    role="alert"
                  >
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div className="flex-1 font-medium">{errorMessage}</div>
                  </div>
                )}

                <form
                  id="login-form"
                  onSubmit={handleFormSubmit}
                  noValidate
                  className="space-y-5 text-left"
                >
                  {/* Field: email_modul (§6.2, §6.4) */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="email_modul"
                      className="block text-sm font-semibold text-slate-700"
                    >
                      Email
                    </label>
                    <input
                      id="email_modul"
                      type="email"
                      autoComplete="email"
                      placeholder="contoh: bidan@sehat.id"
                      disabled={isLoading}
                      className={`w-full rounded-xl border bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 transition-all duration-300 ease-in-out ${errors.email_modul
                        ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
                        : "border-slate-300 focus:border-emerald-600 focus:ring-emerald-500/20"
                        }`}
                      {...emailRegister}
                      onChange={(e) => {
                        // Pembersihan spasi otomatis saat pengguna mengetik (auto-trim)
                        const raw = e.target.value;
                        const trimmed = raw.trim();
                        if (raw !== trimmed) {
                          e.target.value = trimmed;
                        }
                        emailRegister.onChange(e);
                      }}
                      onBlur={(e) => {
                        // Pembersihan spasi otomatis saat berpindah kolom (onBlur)
                        const trimmed = e.target.value.trim();
                        if (e.target.value !== trimmed) {
                          e.target.value = trimmed;
                        }
                        setValue("email_modul", trimmed, { shouldValidate: true });
                        emailRegister.onBlur(e);
                      }}
                    />
                    {errors.email_modul && (
                      <p className="text-xs text-red-600 font-medium">
                        {errors.email_modul.message}
                      </p>
                    )}
                  </div>

                  {/* Field: password (§6.2, §6.4) */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="password"
                      className="block text-sm font-semibold text-slate-700"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Masukkan kata sandi"
                        disabled={isLoading}
                        className={`w-full rounded-xl border bg-slate-50/50 px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60 transition-all duration-300 ease-in-out ${errors.password
                          ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
                          : "border-slate-300 focus:border-emerald-600 focus:ring-emerald-500/20"
                          }`}
                        {...register("password", {
                          required: "Password wajib diisi.",
                        })}
                      />
                      <button
                        id="toggle-password-visibility-btn"
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        disabled={isLoading}
                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 transition-colors duration-300 ease-in-out hover:text-slate-600 focus:outline-none"
                        aria-label={
                          showPassword
                            ? "Sembunyikan password"
                            : "Tampilkan password"
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {errors.password && (
                      <p className="text-xs text-red-600 font-medium">
                        {errors.password.message}
                      </p>
                    )}
                  </div>

                  {/* Primary CTA: Masuk (§7.1, §7.2, §18.4, §18.5 03.md) — Hijau daun segar selaras Landing Page */}
                  <button
                    id="login-submit-btn"
                    type="submit"
                    disabled={isLoading}
                    className="group relative mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 to-green-600 px-6 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition-all duration-300 ease-in-out hover:from-emerald-700 hover:to-green-700 hover:shadow-[0_0_20px_rgba(34,197,94,0.45)] focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isLoading ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin text-white"
                          style={{ animationDuration: "700ms" }}
                          aria-hidden="true"
                        />
                        <span
                          className="animate-in fade-in"
                          style={{ animationDuration: "500ms" }}
                        >
                          Memproses...
                        </span>
                      </>
                    ) : (
                      <span>Masuk</span>
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* Bottom spacer for perfect vertical balance when top nav is present */}
            <div className="hidden sm:block h-6 pointer-events-none select-none" aria-hidden="true" />
          </section>
        </div>
      </div>
    </main>
  );
}

export default function LoginClient() {
  return (
    <Suspense
      fallback={
        <main className="relative flex min-h-screen w-full items-center justify-center bg-slate-100/90 p-4">
          <div className="flex items-center gap-2 text-slate-500 font-sans text-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            <span>Memuat halaman login...</span>
          </div>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
