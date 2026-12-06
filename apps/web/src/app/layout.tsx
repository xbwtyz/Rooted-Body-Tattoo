import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../styles/tokens.css";
import "../styles/base.css";

export const metadata: Metadata = {
  title: "Rooted Body Tattoo | Foundation preview",
  description: "Internal development preview; not a live booking website.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
