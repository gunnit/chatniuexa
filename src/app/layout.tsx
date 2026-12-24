import type { Metadata } from "next";
import { Instrument_Serif, Plus_Jakarta_Sans, Geist_Mono } from "next/font/google";
import { getLocale } from "next-intl/server";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ChatAziendale.it - AI Chatbots Trained on Your Data",
  description: "Deploy intelligent AI chatbots that learn from your business data and provide accurate, cited responses to your customers.",
  metadataBase: new URL("https://chataziendale.it"),
  openGraph: {
    type: "website",
    siteName: "ChatAziendale",
    locale: "en",
    alternateLocale: "it",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <head>
        <meta name="google-site-verification" content="HBuRapLOU13G9zbD5XcOwCFd1VoUXdBvbS_lL287Cn0" />
        <link rel="preconnect" href="https://chatniuexa.onrender.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://prod.spline.design" />
        <link rel="dns-prefetch" href="https://chatniuexa.onrender.com" />
      </head>
      <body
        className={`${instrumentSerif.variable} ${plusJakarta.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
