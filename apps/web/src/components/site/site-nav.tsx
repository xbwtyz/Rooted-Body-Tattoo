"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Home" },
  { href: "/artists", label: "Artists" },
  { href: "/gallery", label: "Gallery" },
  { href: "/booking", label: "Booking" },
  { href: "/information", label: "Information" },
] as const;

export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary navigation" className="site-nav">
      {links.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : href !== "/" && pathname.startsWith(href + "/") ? "location" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
