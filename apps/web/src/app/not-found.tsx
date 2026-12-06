import Link from "next/link";

export default function NotFound() {
  return <section className="page-intro"><h1>Page not found</h1><p>This page is not available in the studio preview.</p><div className="hero-actions"><Link className="primary-link" href="/">Return home</Link><Link className="secondary-link" href="/information">Studio information</Link></div></section>;
}
