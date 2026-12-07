import Link from "next/link";
import {Surface} from "../components/ui/surface";
import {ArtistCard} from "../components/site/artist-card";
import {publicContent} from "../content/public-repository";
import {BrandLogo} from "../components/site/brand-image";
import {AtelierImage,AtelierDivider} from "../components/site/atelier-image";
export default function Home(){
  return <div className="public-content public-home">
    <section className="hero public-hero">
      <div className="hero-copy"><p className="eyebrow">Rooted Body Tattoo · Seattle</p><h1>Art with roots.</h1><p className="intro-copy">Individual artistry, intentional expression and a space to explore your next tattoo.</p><p className="preview-copy">Proposed studio website copy · Development preview</p><div className="hero-actions"><Link className="primary-link" href="/artists">Explore artists</Link><Link className="secondary-link" href="/booking">Booking preview</Link></div></div>
      <div className="hero-brand" aria-hidden="true"><AtelierImage asset="hero" className="atelier-hero" eager/><svg className="hero-ornament" viewBox="0 0 300 340" fill="none" focusable="false"><g stroke="currentColor" strokeWidth="1.2"><path d="M150 330Q98 170 165 20M136 244Q63 126 24 178Q47 265 136 244M145 182Q240 79 282 112Q247 205 145 182M156 112Q85 35 51 66Q79 134 156 112"/><path d="M150 330Q180 216 224 230M150 330Q85 262 45 284"/></g></svg><BrandLogo decorative/></div>
    </section>
    <AtelierDivider/>
    <section className="public-section" aria-labelledby="artist-heading"><div className="section-heading"><p className="eyebrow">Meet the studio</p><h2 id="artist-heading">Our artists</h2></div><div className="artist-directory">{publicContent.artists().map(profile=><ArtistCard key={profile.slug} profile={profile}/>)}</div></section>
    <section aria-labelledby="explore-heading" className="home-explore public-section"><div className="section-heading"><p className="eyebrow">Your next step</p><h2 id="explore-heading">Explore the studio</h2></div><div className="section-grid">
      <Surface><h3>Artwork</h3><p>Explore the future artist-managed portfolio experience.</p><Link href="/gallery">Explore gallery</Link></Surface>
      <Surface><h3>Appointments</h3><p>Direct booking and artist-reviewed requests are planned.</p><Link href="/booking">Booking preview</Link></Surface>
      <Surface><h3>Information</h3><p>Preparation, aftercare and frequently asked questions.</p><Link href="/information">Studio information</Link></Surface>
    </div></section>
  </div>;
}
