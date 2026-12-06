import type { Metadata } from "next";
import { PageIntro } from "../../components/site/page-intro";
import { Surface } from "../../components/ui/surface";

export const metadata: Metadata = { title: "Information" };
export default function Information() {
  return (
    <>
      <PageIntro eyebrow="Studio guidance" title="Information">Preparation, aftercare and frequently asked questions will be available here after studio review.</PageIntro>
      <div className="section-grid">
        <Surface><h2>Preparation</h2><p>Awaiting approved studio guidance.</p></Surface>
        <Surface><h2>Aftercare</h2><p>Awaiting approved studio guidance.</p></Surface>
        <Surface><h2>FAQs</h2><p>Awaiting approved studio information and policies.</p></Surface>
      </div>
    </>
  );
}
