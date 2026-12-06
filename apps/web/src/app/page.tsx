import Link from "next/link";
import {Surface} from "../components/ui/surface";
import {ArtistCard} from "../components/site/artist-card";
import {publicContent} from "../content/public-repository";
import {BrandLogo} from "../components/site/brand-image";
export default function Home(){
  return <>
    <section className="hero public-hero">
      <div className="hero-copy"><p className="eyebrow">Rooted Body Tattoo · Seattle</p><h1>Art with roots.</h1><p className="intro-copy">Individual artistry, intentional expression and a space to explore your next tattoo.</p><p className="preview-copy">Proposed studio website copy · Development preview</p><div className="hero-actions"><Link className="primary-link" href="/artists">Explore artists</Link><Link className="secondary-link" href="/booking">Booking preview</Link></div></div>
      <div className="hero-brand" aria-hidden="true"><BrandLogo decorative/></div>
    </section>
    <section className="public-section" aria-labelledby="artist-heading"><div className="section-heading"><p className="eyebrow">Meet the studio</p><h2 id="artist-heading">Our artists</h2></div><div className="artist-directory">{publicContent.artists().map(profile=><ArtistCard key={profile.slug} profile={profile}/>)}</div></section>
    <section aria-labelledby="explore-heading" className="home-explore public-section"><h2 id="explore-heading">Explore the studio</h2><div className="section-grid">
      <Surface><h3>Artwork</h3><p>Explore the future artist-managed portfolio experience.</p><Link href="/gallery">Explore gallery</Link></Surface>
      <Surface><h3>Appointments</h3><p>Direct booking and artist-reviewed requests are planned.</p><Link href="/booking">Booking preview</Link></Surface>
      <Surface><h3>Information</h3><p>Preparation, aftercare and frequently asked questions.</p><Link href="/information">Studio information</Link></Surface>
    </div></section>
  </>;
}
