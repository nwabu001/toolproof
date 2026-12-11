import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-24 text-center">
      <LogoMark size={56} className="mx-auto" />
      <h1 className="mt-6 text-3xl font-semibold text-white">Page not found</h1>
      <p className="mt-3 text-slate-400">That page doesn&apos;t exist. The scanner is a good place to start.</p>
      <Link href="/scan" className="btn-primary mt-8">Go to the scanner</Link>
    </div>
  );
}
