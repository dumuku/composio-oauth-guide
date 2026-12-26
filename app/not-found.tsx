import type { Metadata } from "next";
import Link from "next/link";
import { AppSearch } from "@/components/home/app-search";
import { ArrowRightIcon } from "@/components/icons";
import { libraryApps } from "@/lib/guides";

export const metadata: Metadata = { title: "No guide found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[76rem] px-4 py-20 sm:px-8 sm:py-28">
      <h1 className="text-4xl font-semibold tracking-tight">
        There is no guide at this address
      </h1>
      <p className="mt-2 mb-6 text-lg">Search for the app instead.</p>
      <AppSearch library={libraryApps} />
      <Link
        href="/#library"
        className="mt-6 inline-flex items-center gap-1.5 rounded font-medium text-accent"
      >
        Open the library
        <ArrowRightIcon />
      </Link>
    </div>
  );
}
