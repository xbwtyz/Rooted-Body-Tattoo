import {isOfferingDefinition,isBookingArtistRecord} from "./offerings.ts";
import {isCalendarConfig} from "./calendar.ts";
import { isId, isInstant, isArtist, isPortfolioItem, isAvailabilityBlock, isBooking, isCustomer, publicArtist, publicPortfolio } from "./contracts.ts";

// These are verified-context contracts, NOT authentication. Future server adapters must
// derive principal and resource ownership from trusted storage, never client claims.
export type Principal =
  | Readonly<{ kind: "anonymous" }>
  | Readonly<{ kind: "management"; accountId: string; status: "active" | "invited" | "deactivated" }>
  | Readonly<{ kind: "artist"; accountId: string; artistId: string; status: "active" | "invited" | "deactivated" }>
  | Readonly<{ kind: "customer"; accountId: string; customerId: string; status: "active" | "invited" | "deactivated" }>
  | Readonly<{ kind: "guest-booking"; bookingId: string; expiresAt: string; revoked: boolean }>;
export type Decision = "allow-intent" | "deny" | "policy-pending";
export type Action =
  | "artist.public.read" | "portfolio.public.read" | "artist.profile.edit" | "artist.pricing.edit"
  | "artist.deposit.edit" | "portfolio.edit" | "availability.edit" | "availability.schedule.edit" | "artist.booking-mode.edit"
  | "offering.edit" | "artist.booking-link.edit" | "artist.invite" | "artist.deactivate" | "booking.request.review" | "booking.read"
  | "booking.change.request" | "booking.deposit.waive" | "booking.refund.request"
  | "customer.profile.read" | "customer.history.read" | "studio.dashboard.read"
  | "studio.finance.read" | "studio.content.edit" | "reference.read" | "resource.configure"
  | "payment.confirm" | "booking.confirm";
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
function active(p: Obj): boolean {
  return p.status === "active" && isId(p.accountId);
}
function artistOwns(p: Obj, artist: unknown): boolean {
  return p.kind === "artist" && active(p) && isId(p.artistId) && isArtist(artist) &&
    artist.status === "active" && artist.id === p.artistId && artist.accountId === p.accountId;
}
function customerOwns(p: Obj, customer: unknown): boolean {
  return p.kind === "customer" && active(p) && isId(p.customerId) && isCustomer(customer) &&
    customer.id === p.customerId && customer.accountId === p.accountId;
}
function guestOwns(p: Obj, bookingId: string, now: unknown): boolean {
  return p.kind === "guest-booking" && isId(p.bookingId) && p.bookingId === bookingId &&
    p.revoked === false && isInstant(p.expiresAt) && isInstant(now) && now < p.expiresAt;
}
function knownPrincipal(p: Obj): boolean {
  if (p.kind === "anonymous") return true;
  if (p.kind === "guest-booking") return isId(p.bookingId) && isInstant(p.expiresAt) && typeof p.revoked === "boolean";
  if (!isId(p.accountId) || (p.status !== "active" && p.status !== "invited" && p.status !== "deactivated")) return false;
  if (p.kind === "management") return true;
  if (p.kind === "artist") return isId(p.artistId);
  if (p.kind === "customer") return isId(p.customerId);
  return false;
}
// Allow-intent only answers a capability question. It cannot authorize writes,
// execute booking transitions, verify payment, publish data, or replace RLS.
export function decide(principal: unknown, action: unknown, target: unknown, now?: unknown): Decision {
  if (!object(principal) || !knownPrincipal(principal) || !object(target)) return "deny";
  const p = principal;
  const t = target;
  const management = p.kind === "management" && active(p);
  switch (action) {
    case "artist.public.read":
      return t.kind === "artist" && publicArtist(t.artist) ? "allow-intent" : "deny";
    case "portfolio.public.read":
      return t.kind === "portfolio" && publicPortfolio(t.item, t.artist) ? "allow-intent" : "deny";
    case "artist.profile.edit":
    case "artist.pricing.edit":
    case "artist.deposit.edit":
    case "artist.booking-mode.edit":
      return t.kind === "artist" && artistOwns(p, t.artist) ? "allow-intent" : "deny";
    case "portfolio.edit":
      return t.kind === "portfolio" && isPortfolioItem(t.item) && isArtist(t.artist) &&
        t.item.artistId === t.artist.id && artistOwns(p, t.artist) ? "allow-intent" : "deny";
    case "offering.edit":
      return t.kind==="offering"&&isOfferingDefinition(t.offering)&&isArtist(t.artist)&&t.offering.artistId===t.artist.id&&artistOwns(p,t.artist)?"allow-intent":"deny";
    case "artist.booking-link.edit":
      return t.kind==="booking-artist"&&isBookingArtistRecord(t.record)&&artistOwns(p,t.record.artist)?"allow-intent":"deny";
    case "availability.schedule.edit":
      return t.kind === "schedule" && isCalendarConfig(t.schedule) && isArtist(t.artist) && t.schedule.artistId === t.artist.id && artistOwns(p,t.artist) ? "allow-intent" : "deny";
    case "availability.edit":
      return t.kind === "availability" && isAvailabilityBlock(t.block) && isArtist(t.artist) &&
        t.block.artistId === t.artist.id && t.block.kind !== "external-busy" &&
        artistOwns(p, t.artist) ? "allow-intent" : "deny";
    case "artist.invite":
      return management && t.kind === "studio" ? "allow-intent" : "deny";
    case "artist.deactivate":
      return management && t.kind === "artist" && isArtist(t.artist) && t.artist.status !== "deactivated" ? "allow-intent" : "deny";
    case "booking.request.review":
      return t.kind === "booking" && isBooking(t.booking) && isArtist(t.artist) &&
        t.booking.artistId === t.artist.id && t.booking.mode === "approval" &&
        (t.booking.status === "requested" || t.booking.status === "under_review") &&
        artistOwns(p, t.artist) ? "allow-intent" : "deny";
    case "booking.read":
    case "booking.change.request": {
      if (t.kind !== "booking" || !isBooking(t.booking)) return "deny";
      const owns = (isCustomer(t.customer) && t.customer.id === t.booking.customerId && customerOwns(p, t.customer)) ||
        guestOwns(p, t.booking.id, now);
      if (action === "booking.change.request") return owns && t.booking.status === "confirmed" ? "allow-intent" : "deny";
      if (owns) return "allow-intent";
      if (isArtist(t.artist) && t.artist.id === t.booking.artistId && artistOwns(p, t.artist)) return "allow-intent";
      return management ? "policy-pending" : "deny";
    }
    case "customer.history.read":
      return t.kind === "customer" && customerOwns(p, t.customer) ? "allow-intent" : "deny";
    case "customer.profile.read":
      if (t.kind !== "customer" || !isCustomer(t.customer)) return "deny";
      if (customerOwns(p, t.customer)) return "allow-intent";
      return management ? "policy-pending" : "deny";
    case "studio.dashboard.read":
    case "studio.finance.read":
      return management && t.kind === "studio" ? "allow-intent" : "deny";
    case "booking.deposit.waive":
    case "booking.refund.request":
      return management && t.kind === "booking" && isBooking(t.booking) ? "policy-pending" : "deny";
    case "studio.content.edit":
    case "resource.configure":
      return management && t.kind === "studio" ? "policy-pending" : "deny";
    case "reference.read":
      // Private intake access and retention unresolved (R06/R07).
      return "deny";
    case "payment.confirm":
    case "booking.confirm":
    default:
      return "deny";
  }
}
