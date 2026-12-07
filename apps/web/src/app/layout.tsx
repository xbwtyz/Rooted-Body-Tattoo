import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {BrandLogo} from "../components/site/brand-image";
import { SiteNav } from "../components/site/site-nav";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/site.css";
import "../styles/demo.css";
import "../styles/atlas.css";
import "../styles/art.css";
import "../styles/welcoming.css";
import "../styles/journey.css";
import "../styles/pocket.css";
import "../styles/accessible.css";

export const metadata: Metadata = {
  title: { default: "Rooted Body Tattoo | Development preview", template: "%s | Rooted Body Tattoo" },
  description: "Explore the Rooted Body Tattoo studio website preview, artist profiles and fictional booking journey.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="public-theme">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <div className="preview-banner" role="note">Development preview · Not accepting bookings or payments</div>
        <header className="site-header">
          <div className="site-width header-inner">
            <Link href="/" className="wordmark" aria-label="Rooted Body Tattoo home"><BrandLogo/></Link>
            <SiteNav />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="site-width site-main">{children}</main>
        <footer className="site-footer">
          <div className="site-width footer-inner">
            <div className="studio-footer-identity"><span>Rooted Body Tattoo · Studio website preview</span><p>Seattle · Artist portfolios and appointment information</p></div><nav aria-label="Studio footer" className="studio-footer-nav"><Link href="/artists">Meet the artists</Link><Link href="/gallery">View the gallery</Link><Link href="/booking">Explore booking</Link><Link href="/information">Studio guidance</Link></nav>
            <div className="footer-preview-links"><Link prefetch={false} href="/design-preview">Design foundation</Link><Link prefetch={false} href="/preview/atlas">Garden Atlas review</Link><Link prefetch={false} href="/preview/color">Color of Art review</Link><Link prefetch={false} href="/preview/artist">Artist prototype</Link><Link prefetch={false} href="/preview/artist/sanctuary">Artist sanctuary</Link><Link prefetch={false} href="/preview/management">Management prototype</Link><Link prefetch={false} href="/preview/management/observatory">Keeper observatory</Link><Link prefetch={false} href="/preview/customer">Returning customer prototype</Link></div>
          </div>
        </footer>
      </body>
    </html>
  );
}
