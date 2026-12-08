import type {Metadata} from "next";
import Link from "next/link";
import {PageIntro} from "../../components/site/page-intro";
import {GalleryPreview} from "../../components/site/gallery-preview";
import {AtelierDivider} from "../../components/site/atelier-image";
export const metadata:Metadata={title:"Gallery", description: "Illustrative portfolio layouts; approved tattoo photographs will be added later."};
export default function Gallery(){
  return <div className="public-content public-gallery"><PageIntro eyebrow="Portfolio" title="Gallery">A future home for artist-managed tattoo photography.</PageIntro><section className="surface"><h2>Artist portfolios</h2><p>No approved tattoo photographs are available in this preview. Artwork will be added only with permission.</p><Link href="/artists/sara-berlin">Visit Sara Berlin&apos;s profile</Link></section><AtelierDivider/><GalleryPreview/></div>;
}
