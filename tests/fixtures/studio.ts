import type { Artist, Booking, Customer, PortfolioItem, AvailabilityBlock, SessionOffering } from "../../apps/web/src/domain/contracts.ts";
import type { Principal } from "../../apps/web/src/domain/authorization.ts";
// Entirely invented identifiers and example.invalid contact data, never real studio records.
export const now = "2030-01-01T12:00:00.000Z";
export const range = { start: "2030-01-02T12:00:00.000Z", end: "2030-01-02T13:00:00.000Z" };
export const resident: Artist = { id: "artist-a", accountId: "account-a", status: "active", engagement: "resident", displayName: "Synthetic Artist A", biography: "Fixture only", published: true, bookingMode: "both", publicPricing: false, startingPrice: { currency: "USD", minor: 12345 }, deposit: { kind: "percentage", basisPoints: 1500 } };
export const guest: Artist = { ...resident, id: "artist-b", accountId: "account-b", engagement: "guest", displayName: "Synthetic Artist B" };
export const portfolio: PortfolioItem = { id: "portfolio-a", artistId: resident.id, published: true, assetId: "synthetic-asset", alt: "Synthetic placeholder" };
export const block: AvailabilityBlock = { id: "block-a", artistId: resident.id, range, kind: "available" };
export const customer: Customer = { id: "customer-a", accountId: "client-a", email: "synthetic@example.invalid" };
export const request: Booking = { id: "booking-a", artistId: resident.id, customerId: customer.id, mode: "approval", status: "requested", slot: null };
export const confirmed: Booking = { ...request, status: "confirmed", slot: range };
export const offering: SessionOffering = { kind: "defined", id: "offering-a", artistId: resident.id, durationMinutes: 60, price: { currency: "USD", minor: 12345 } };
export const anon: Principal = { kind: "anonymous" };
export const manager: Principal = { kind: "management", accountId: "manager-a", status: "active" };
export const artistA: Principal = { kind: "artist", accountId: resident.accountId, artistId: resident.id, status: "active" };
export const artistB: Principal = { kind: "artist", accountId: guest.accountId, artistId: guest.id, status: "active" };
export const client: Principal = { kind: "customer", accountId: "client-a", customerId: customer.id, status: "active" };
export const guestLink: Principal = { kind: "guest-booking", bookingId: confirmed.id, expiresAt: "2030-01-01T13:00:00.000Z", revoked: false };
