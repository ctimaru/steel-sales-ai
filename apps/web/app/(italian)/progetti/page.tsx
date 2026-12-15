import type { Metadata } from "next";
import { ConsumerEntry, type ConsumerSearch } from "@/components/b2c1-consumer-entry";
import { privateNoIndexRobots } from "@/lib/seo";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "I miei progetti", robots: privateNoIndexRobots };
export default async function PersonalProjects({ searchParams }: { searchParams: Promise<ConsumerSearch> }) {
  return <ConsumerEntry locale="it" search={await searchParams}/>;
}
