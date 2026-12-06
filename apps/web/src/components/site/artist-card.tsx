import Link from "next/link";
import type {PublicProfile} from "../../content/public-artists";
import {ArtistPortrait} from "./brand-image";
export function ArtistCard({profile}:{profile:PublicProfile}){
  return <article className="artist-card">
    {profile.portrait==="portrait"&&<ArtistPortrait/>}
    <div className="artist-card-copy"><p className="eyebrow">{profile.role}</p><h2>{profile.name}</h2><p>Artist profile preview</p><Link className="secondary-link" href={"/artists/"+profile.slug}>View {profile.name}&apos;s profile</Link></div>
  </article>;
}
