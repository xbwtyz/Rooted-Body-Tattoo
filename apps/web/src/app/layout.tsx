import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { SiteNav } from "../components/site/site-nav";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/site.css";

export const metadata: Metadata = {
  title: { default: "Rooted Body Tattoo | Development preview", template: "%s | Rooted Body Tattoo" },
  description: "Internal development preview; not a live booking website.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <div className="preview-banner" role="note">Development preview · Not accepting bookings or payments</div>
        <header className="site-header">
          <div className="site-width header-inner">
            <Link href="/" className="wordmark">Rooted Body <span>Tattoo</span></Link>
            <SiteNav />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="site-width site-main">{children}</main>
        <footer className="site-footer">
          <div className="site-width footer-inner">
            <span>Rooted Body Tattoo · Studio website preview</span>
            <Link href="/design-preview">Design foundation</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
