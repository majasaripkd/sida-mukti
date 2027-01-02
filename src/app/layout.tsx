import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { PwaRegister } from "@/components/pwa-register";
import {
  APPLICATION_NAME,
  SEO_DESCRIPTION,
  SEO_KEYWORDS,
  SEO_OPEN_GRAPH_IMAGES,
  SEO_TITLE_DEFAULT,
  SEO_TITLE_TEMPLATE,
  SITE_NAME,
  resolveSiteUrl,
} from "@/lib/seo";

import "./globals.css";

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700", "900"],
  variable: "--font-roboto",
  display: "swap",
});

const siteUrl = resolveSiteUrl();
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: APPLICATION_NAME,
  title: {
    default: SEO_TITLE_DEFAULT,
    template: SEO_TITLE_TEMPLATE,
  },
  description: SEO_DESCRIPTION,
  keywords: SEO_KEYWORDS,
  authors: [{ name: "Posyandu Sida Mukti — PKD Desa Majasari" }],
  creator: "Posyandu Sida Mukti (PKD Desa Majasari, Kec. Bukateja, Kab. Purbalingga)",
  publisher: "Poliklinik Kesehatan Desa (PKD) Majasari",
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: "/",
    siteName: SITE_NAME,
    title: SEO_TITLE_DEFAULT,
    description: SEO_DESCRIPTION,
    images: SEO_OPEN_GRAPH_IMAGES,
  },
  twitter: {
    card: "summary",
    title: SEO_TITLE_DEFAULT,
    description: SEO_DESCRIPTION,
    images: [SEO_OPEN_GRAPH_IMAGES[0]!.url],
  },
  ...(googleSiteVerification
    ? {
        verification: {
          google: googleSiteVerification,
        },
      }
    : {}),
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SIPM",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

interface RootLayoutProps {
  children: ReactNode;
}

export default async function RootLayout({
  children,
}: Readonly<RootLayoutProps>) {
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? undefined;

  return (
    <html
      lang="id"
      className={roboto.variable}
      style={{ colorScheme: "light" }}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if ('scrollRestoration' in history) {
                  history.scrollRestoration = 'manual';
                }
                if (!window.location.hash) {
                  window.scrollTo(0, 0);
                }
                window.addEventListener('DOMContentLoaded', function() {
                  if (!window.location.hash) {
                    window.scrollTo(0, 0);
                  }
                });
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className={`${roboto.variable} font-sans`}>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
