import { AppSearch } from "@/components/home/app-search";
import { GuideCard } from "@/components/home/guide-card";
import { HomeIntro } from "@/components/home/live-research";
import { curatedGuides, libraryApps } from "@/lib/guides";

export default function HomePage() {
  return (
    <>
      <section className="bg-ink">
        <div className="mx-auto max-w-[76rem] px-4 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16">
          <h1 className="max-w-3xl text-[2rem] leading-[1.1] font-semibold tracking-[-0.03em] text-white sm:text-5xl">
            Know what an OAuth integration takes before you build it
          </h1>
          <HomeIntro />
          <AppSearch library={libraryApps} />
        </div>
      </section>

      <section
        id="library"
        aria-labelledby="library-title"
        className="mx-auto max-w-[76rem] scroll-mt-4 px-4 pt-8 pb-16 sm:px-8"
      >
        <h2
          id="library-title"
          className="flex items-center gap-2.5 text-xl font-semibold tracking-tight"
        >
          Integration library
          <span className="rounded-full bg-ink/8 px-2 text-sm leading-6 font-medium tracking-normal text-body">
            {curatedGuides.length - 1}
          </span>
        </h2>
        {/* One guide fills the row. More guides share it, three at most. */}
        <ul className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,16.5rem),1fr))] gap-4">
          {curatedGuides.slice(0,-1).map((guide) => (
            <li key={guide.app.id} className="@container">
              <GuideCard guide={guide} />
            </li>
          ))}
        </ul>
        <aside className="mt-6 rounded-xl border border-line bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl"><h2 className="text-lg font-semibold text-ink">How the agent researched Asana</h2>
          <p className="mt-1 text-body">The agent opened 12 pages and drafted this example in 3m 08s. Review caught a test that required an extra permission. This saved example includes the correction.</p></div>
          <a className="font-medium text-accent hover:underline" href="/asana/">Open Asana guide</a>
        </aside>
      </section>
    </>
  );
}
