import Link from "next/link";
import type {PublicProfile} from "../../content/public-artists";
import {ArtistPortrait} from "./brand-image";
export function ArtistCard({profile}:{profile:PublicProfile}){
  return <article className="artist-card">
    {profile.portrait==="portrait"&&<ArtistPortrait/>}
    <div className="artist-card-copy"><p className="eyebrow">{profile.role}</p><h2>{profile.name}</h2><p>Artist profile preview</p><div className="artist-card-actions"><Link className="secondary-link" href={"/artists/"+profile.slug}>View {profile.name}&apos;s profile</Link><Link className="primary-link" href={"/booking?artist="+encodeURIComponent(profile.slug)}>Explore {profile.name}&apos;s booking preview</Link></div></div>
  </article>;
}
