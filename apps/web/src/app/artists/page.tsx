import type {Metadata} from "next";
import {PageIntro} from "../../components/site/page-intro";
import {ArtistCard} from "../../components/site/artist-card";
import {publicContent} from "../../content/public-repository";
export const metadata:Metadata={title:"Artists", description: "Artist directory preview with owner-approved public profiles."};
export default function Artists(){
  return <div className="public-content public-directory"><PageIntro eyebrow="The studio" title="Artists">Meet the artists behind Rooted Body Tattoo.</PageIntro><div className="artist-directory">{publicContent.artists().map(profile=><ArtistCard key={profile.slug} profile={profile}/>)}</div><p className="preview-copy">Owner-approved name and role only. Biography, portfolio, pricing and booking details await approval.</p></div>;
}
