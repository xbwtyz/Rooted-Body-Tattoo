import type {Metadata} from "next";
import {PageIntro} from "../../components/site/page-intro";
import {ArtistCard} from "../../components/site/artist-card";
import {listProfiles} from "../../content/public-artists";
export const metadata:Metadata={title:"Artists"};
export default function Artists(){
  return <><PageIntro eyebrow="The studio" title="Artists">Meet the artists behind Rooted Body Tattoo.</PageIntro><div className="artist-directory">{listProfiles().map(profile=><ArtistCard key={profile.slug} profile={profile}/>)}</div><p className="preview-copy">Owner-approved name and role only. Biography, portfolio, pricing and booking details await approval.</p></>;
}
