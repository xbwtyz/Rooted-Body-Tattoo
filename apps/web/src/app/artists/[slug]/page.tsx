import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import {PageIntro} from "../../../components/site/page-intro";
import {ArtistPortrait} from "../../../components/site/brand-image";
import {publicContent} from "../../../content/public-repository";
export const dynamicParams=false;
export function generateStaticParams(){return publicContent.artists().map(p=>({slug:p.slug}));}
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{const p=publicContent.artist((await params).slug);return {title:p?.name??"Artist not found",description:p?`${p.name} — ${p.role}. Artist profile preview; biography and booking details await approval.`:"Artist profile unavailable in this preview."};}
export default async function ArtistProfile({params}:Props){
  const profile=publicContent.artist((await params).slug);if(!profile)notFound();
  return <div className="public-content public-profile"><Link href="/artists">All artists</Link><PageIntro eyebrow={profile.role} title={profile.name}>Artist profile preview</PageIntro><div className="profile-grid">{profile.portrait==="portrait"&&<ArtistPortrait/>}<section className="surface profile-details"><h2>About the artist</h2><p>{profile.biography||"Biography awaiting artist-approved copy."}</p><h2>Portfolio</h2><p>No approved tattoo photographs have been supplied yet.</p><Link href="/gallery">Explore gallery layout preview</Link><h2>Booking</h2><p>Booking and pricing are not available in this preview.</p><Link className="primary-link" href={"/booking?artist="+encodeURIComponent(profile.slug)}>Booking preview</Link></section></div></div>;
}
