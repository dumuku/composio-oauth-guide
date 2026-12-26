import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GuideWorkspace } from "@/components/guide/guide-workspace";
import { curatedGuides } from "@/lib/guides";
import { findGuide } from "@/lib/stored-guides";

export function generateStaticParams() {
  return curatedGuides.map((guide) => ({ app: guide.app.id }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[app]">): Promise<Metadata> {
  const { app: id } = await params;
  const guide = await findGuide(id);
  if (!guide) return { title: "No guide found" };
  const { app } = guide;
  return {
    title: `${app.name} integration guide`,
    description: `Which OAuth route ${app.name} needs, how much work it takes, who has to approve it and what could block you.`,
  };
}

export default function GuidePage(props: PageProps<"/[app]">) {
  return (
    <Suspense
      fallback={
        <p className="mx-auto max-w-6xl px-5 py-24 text-muted sm:px-8">
          Opening the guide…
        </p>
      }
    >
      <GuideForLink {...props} />
    </Suspense>
  );
}

async function GuideForLink({ params, searchParams }: PageProps<"/[app]">) {
  const { app: id } = await params;
  const guide = await findGuide(id);
  if (!guide) notFound();
  // GuideWorkspace reads the selection from the address. Waiting for it here
  // lets the server send the finished guide instead of an empty page.
  await searchParams;
  return <GuideWorkspace guide={guide} />;
}
