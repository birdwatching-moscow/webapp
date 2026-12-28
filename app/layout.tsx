import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { DEFAULT_SHARE_IMAGE, SITE_NAME, OG_LOCALE } from "@/utils/buildPageMetadata";

export const metadata = {
  metadataBase: new URL(env.APP_URL),
  title: "Birdwatching Moscow",
  description: "Бёрдвотчинг в Москве, экспедиции по России и за границей",
  openGraph: {
    type: 'website',
    locale: OG_LOCALE,
    siteName: SITE_NAME,
    title: "Birdwatching Moscow",
    description: "Бёрдвотчинг в Москве, экспедиции по России и за границей",
    images: [DEFAULT_SHARE_IMAGE],
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.png', type: 'image/png', sizes: '32x32' },
    ],
  },
} satisfies Metadata;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();

  return (
    <html lang="ru" data-scroll-behavior="smooth">
      <body>
        <Providers session={session}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
