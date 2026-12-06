import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "../../components/site/page-intro";
import { Surface } from "../../components/ui/surface";

export const metadata: Metadata = { title: "Artists" };
export default function Artists() {
  return (
    <>
      <PageIntro eyebrow="The studio" title="Artists">Each artist will have their own profile and portfolio, with pricing visibility under their control.</PageIntro>
      <Surface><h2>Profiles coming later</h2><p>No artist records, biographies or rates have been imported into this preview.</p><Link href="/gallery">Gallery preview</Link></Surface>
    </>
  );
}
