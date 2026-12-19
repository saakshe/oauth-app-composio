import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Brand, SITE_NAME } from "@/components/Brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `${SITE_NAME}: OAuth app setup for your agent`, template: `%s · ${SITE_NAME}` },
  description:
    "What it takes to set up and get approval for an OAuth app: steps, effort, approval wait and sources.",
};

// Runs before paint: saved choice wins, otherwise follow the system setting. Avoids a flash of the wrong theme.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-white text-neutral-950">
        <ThemeToggle />
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 pr-16 pt-5 lg:px-10 xl:pr-10">
          <Brand />
          <Link href="/#skill" className="text-sm text-neutral-500 hover:text-neutral-950">
            Agent skill
          </Link>
        </header>
        {children}
      </body>
    </html>
  );
}
