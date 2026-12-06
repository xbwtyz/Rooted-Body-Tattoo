import type { Metadata } from "next";
import { PageIntro } from "../../components/site/page-intro";
import { Surface } from "../../components/ui/surface";

export const metadata: Metadata = { title: "Gallery" };
export default function Gallery() {
  return (
    <>
      <PageIntro eyebrow="Portfolio" title="Gallery">A dedicated space for artist-managed tattoo photography.</PageIntro>
      <Surface><h2>Portfolio preview</h2><p>Approved studio photography will be added during the content and artist portal cultivations. No stock tattoo images or customer references are included.</p></Surface>
    </>
  );
}
