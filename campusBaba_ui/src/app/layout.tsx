import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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

export const metadata: Metadata = {
  title: "CampusBaba — Your Campus Portal",
  description: "Manage students, teachers, attendance, exams, payments and more.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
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
