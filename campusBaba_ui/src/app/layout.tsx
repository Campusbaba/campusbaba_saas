import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import { CustomToast } from "@/components/reusable/CustomToast";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { I18nProvider } from "@/components/providers/I18nProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import { SupportSessionBanner } from "@/components/layout/SupportSessionBanner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bangla = Noto_Sans_Bengali({
  variable: "--font-bangla",
  subsets: ["bengali"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [{ color: "#4f46e5" }],
};

export const metadata: Metadata = {
  title: { default: "CampusBaba", template: "%s · CampusBaba" },
  description: "School, college, madrasa and coaching management for Bangladesh: admissions, fees, attendance, exams, HR and SMS in one place.",
  applicationName: "CampusBaba",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${bangla.variable} antialiased`}
        suppressHydrationWarning
      >
        <SessionProvider>
          <PreferencesProvider>
            <QueryProvider>
              <I18nProvider>
                <SupportSessionBanner />
                {children}
                <CustomToast />
              </I18nProvider>
            </QueryProvider>
          </PreferencesProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
