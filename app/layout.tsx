import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SimulationBanner } from "@/components/simulation-banner";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { isSimulation } from "@/lib/simulation-mode";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "OAuth Guide for Composio",
    template: "%s | OAuth Guide for Composio",
  },
  description:
    "See which OAuth route an app needs, how much work it takes, who has to approve it and what could block you. Then follow the steps.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:m-3 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to content
        </a>
        {isSimulation && <SimulatedApps />}
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}

async function SimulatedApps() {
  if (process.env.NODE_ENV === "production") return null;
  const { SAMPLE_APPS } = await import("@/dev/simulation");
  return <SimulationBanner apps={SAMPLE_APPS.map(({ name }) => name)} />;
}
