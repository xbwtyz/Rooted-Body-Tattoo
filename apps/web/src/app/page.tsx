import Link from "next/link";
import { Surface } from "../components/ui/surface";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Rooted Body Tattoo</p>
          <h1>Art with roots.</h1>
          <p className="intro-copy">A preview of the new studio website, where artists, portfolios and the booking experience will come together.</p>
          <div className="hero-actions">
            <Link className="primary-link" href="/artists">Explore artists</Link>
            <Link className="secondary-link" href="/booking">Booking preview</Link>
          </div>
        </div>
        <div className="botanical-panel" aria-hidden="true">
          <svg viewBox="0 0 280 260" focusable="false">
            <path d="M140 246 Q122 155 160 18 M147 189 Q74 132 37 124 M146 148 Q199 101 243 85 M151 99 Q98 57 65 45" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
            <path d="M136 182 Q46 191 37 124 Q106 115 136 182 M146 148 Q164 74 243 85 Q225 146 146 148 M151 99 Q68 109 65 45 Q133 38 151 99 M157 65 Q133 28 160 18 Q190 49 157 65" fill="currentColor" opacity=".36"/>
            <circle cx="188" cy="171" r="62" fill="none" stroke="currentColor" opacity=".25"/>
          </svg>
        </div>
      </section>
      <section aria-labelledby="explore-heading" className="home-explore">
        <h2 id="explore-heading">Explore the studio</h2>
        <div className="section-grid">
          <Surface><h3>Artists</h3><p>Individual profiles and portfolios will be available here.</p><Link href="/artists">Meet the artists</Link></Surface>
          <Surface><h3>Gallery</h3><p>A space for approved tattoo photography.</p><Link href="/gallery">Explore gallery</Link></Surface>
          <Surface><h3>Information</h3><p>Preparation, aftercare and frequently asked questions.</p><Link href="/information">Studio information</Link></Surface>
        </div>
      </section>
    </>
  );
}
