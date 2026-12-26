import Link from "next/link";
import { ExternalIcon, ProductMark } from "./icons";

const DOCS =
  "https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app";

export function SiteHeader() {
  const item =
    "flex items-center gap-1.5 rounded-md px-1.5 py-2 text-white/75 transition-colors hover:bg-white/10 hover:text-white sm:px-2.5 max-sm:[&_svg]:hidden";
  return (
    <header className="bg-ink">
      <div className="mx-auto flex min-h-13 max-w-[76rem] flex-wrap items-center justify-between gap-x-1 px-3 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-1.5 rounded text-sm text-white focus-visible:outline-white sm:gap-2.5 sm:text-base max-[360px]:[&_svg]:hidden"
        >
          <ProductMark />
          <span className="font-semibold tracking-tight">OAuth Guide</span>
          <span className="hidden text-white/60 sm:inline">for Composio</span>
        </Link>
        <nav aria-label="Main" className="flex items-center text-sm sm:gap-1">
          <Link href="/#library" className={item}>
            Library
          </Link>
          <a href={DOCS} target="_blank" rel="noreferrer" className={item}>
            Docs
            <ExternalIcon />
          </a>
          <a
            href="https://github.com/dumuku/composio-oauth-guide"
            target="_blank"
            rel="noopener noreferrer"
            className={item}
          >
            GitHub
            <ExternalIcon />
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <p className="mx-auto max-w-[76rem] px-4 py-5 text-sm text-muted sm:px-8">
        Never enter a client secret or token here. This site doesn&apos;t ask for
        them.
      </p>
    </footer>
  );
}
