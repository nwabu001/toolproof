import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Toolproof: know what your AI agent is plugging into", template: "%s · Toolproof" },
  description:
    "Toolproof audits any MCP server before your AI agent connects to it. It finds tool poisoning, prompt injection, data exfiltration and dangerous capabilities, then gives you a trust grade, a ready-to-use policy and a lockfile.",
  openGraph: {
    title: "Toolproof: the trust layer for AI agent tools",
    description: "Audit any MCP server in seconds. Trust grade, plain-language findings, allow/ask/block policy and drift detection.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#070a12" };

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="Toolproof home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 text-sm text-slate-300">
          <Link href="/#how" className="hidden rounded-lg px-3 py-2 hover:bg-white/5 hover:text-white sm:block">How it works</Link>
          <Link href="/#checks" className="hidden rounded-lg px-3 py-2 hover:bg-white/5 hover:text-white sm:block">Checks</Link>
          <Link href="/docs" className="rounded-lg px-3 py-2 hover:bg-white/5 hover:text-white">Docs</Link>
          <Link href="/scan" className="btn-primary ml-2 !py-2 text-sm">Scan a server</Link>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-white/5">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Logo size={24} />
          <span className="hidden text-slate-500 sm:inline">The trust layer for AI agent tools.</span>
        </div>
        <div className="flex flex-wrap gap-5">
          <Link href="/scan" className="hover:text-white">Scanner</Link>
          <Link href="/docs" className="hover:text-white">Docs &amp; API</Link>
          <Link href="/docs#mcp" className="hover:text-white">Use as MCP server</Link>
          <Link href="/docs#cli" className="hover:text-white">CLI &amp; CI</Link>
        </div>
        <p className="text-slate-500">Built for Agent Stack 48 · MIT licensed</p>
      </div>
    </footer>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans text-slate-200 antialiased">
        <Header />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
