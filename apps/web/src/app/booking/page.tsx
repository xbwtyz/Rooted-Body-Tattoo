import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "../../components/site/page-intro";
import { BookingEntry } from "../../components/site/booking-entry";
import { publicContent } from "../../content/public-repository";
import { Surface } from "../../components/ui/surface";

export const metadata: Metadata = { title: "Booking", description: "Explore fictional instant and artist-approved booking scenarios. No reservations or payments." };
export default function Booking() {
  return (
    <div className="public-content public-booking">
      <PageIntro eyebrow="Appointments" title="Booking">The future booking experience will support artist-controlled direct booking and appointment requests.</PageIntro>
      <section aria-label="Booking options" className="section-grid two-columns">
        <Surface><h2>Direct booking</h2><p>Choose an available session when the artist enables instant booking.</p></Surface>
        <Surface><h2>Appointment requests</h2><p>Submit a concept for artist review when approval is required.</p></Surface>
      </section>
      <aside className="notice" aria-label="Booking availability"><strong>Booking is not available in this preview.</strong><p>No appointment form, account, deposit or payment collection is connected.</p></aside>
      <section className="surface"><h2>Explore the guided experience</h2><p>Try our separate fictional booking journey. No real appointments or payments.</p><Link prefetch={false} className="primary-link" href="/preview/booking">Open guided booking preview</Link><p><Link prefetch={false} href="/preview/customer">Open returning customer preview</Link></p></section>
      <BookingEntry artists={publicContent.artists().map(a=>({slug:a.slug,name:a.name}))}/>
    </div>
  );
}
