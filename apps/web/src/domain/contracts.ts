// Provider-independent value and record contracts. No database or live service.
export type Id = string;
export type Instant = string;
export type AccountStatus = "invited" | "active" | "deactivated";
export type ArtistEngagement = "resident" | "guest";
export type BookingMode = "instant" | "approval" | "both";
export type Money = Readonly<{ currency: "USD"; minor: number }>;
export type DepositSetting =
  | Readonly<{ kind: "amount"; amount: Money }>
  | Readonly<{ kind: "percentage"; basisPoints: number }>;
export type TimeRange = Readonly<{ start: Instant; end: Instant }>;
export type Artist = Readonly<{
  id: Id; accountId: Id; status: AccountStatus; engagement: ArtistEngagement;
  displayName: string; biography: string; published: boolean;
  bookingMode: BookingMode; publicPricing: boolean;
  startingPrice: Money | null; deposit: DepositSetting | null;
}>;
export type PortfolioItem = Readonly<{
  id: Id; artistId: Id; published: boolean; assetId: Id; alt: string;
}>;
export type AvailabilityBlock = Readonly<{
  id: Id; artistId: Id; range: TimeRange; kind: "available" | "unavailable" | "external-busy";
}>;
export type Customer = Readonly<{ id: Id; accountId: Id | null; email: string }>;
export type SessionOffering =
  | Readonly<{ kind: "defined"; id: Id; artistId: Id; durationMinutes: number; price: Money }>
  | Readonly<{ kind: "estimated"; id: Id; artistId: Id; durationMinutes: number; estimate: Money | null }>;
export type BookingStatus = "requested" | "under_review" | "approved_offer" | "provisional_hold" | "awaiting_deposit" | "confirmed" | "declined" | "canceled" | "completed" | "expired";
export type Booking = Readonly<{
  id: Id; artistId: Id; customerId: Id; mode: "instant" | "approval";
  status: BookingStatus; slot: TimeRange | null;
}>;
export type CheckoutHold = Readonly<{ bookingId: Id; range: TimeRange }>;
export type ReferenceAsset = Readonly<{ id: Id; bookingId: Id; storageKey: string }>;
export type PublicArtist = Readonly<{
  id: Id; displayName: string; biography: string; startingPrice: Money | null;
}>;
export type PublicPortfolio = Readonly<{ id: Id; artistId: Id; assetId: Id; alt: string }>;

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
export function isId(value: unknown): value is Id {
  return typeof value === "string" && idPattern.test(value);
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}
export function isInstant(value: unknown): value is Instant {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const epoch = Date.parse(value);
  return Number.isFinite(epoch) && new Date(epoch).toISOString() === value;
}
export function isTimeRange(value: unknown): value is TimeRange {
  return record(value) && isInstant(value.start) && isInstant(value.end) && value.start < value.end;
}
export function isMoney(value: unknown): value is Money {
  return record(value) && value.currency === "USD" && integer(value.minor, 0);
}
export function isDepositSetting(value: unknown): value is DepositSetting {
  return record(value) && (
    (value.kind === "amount" && isMoney(value.amount) && !("basisPoints" in value)) ||
    (value.kind === "percentage" && integer(value.basisPoints, 0, 10000) && !("amount" in value))
  );
}
export function isArtist(value: unknown): value is Artist {
  return record(value) && isId(value.id) && isId(value.accountId) &&
    (value.status === "invited" || value.status === "active" || value.status === "deactivated") &&
    (value.engagement === "resident" || value.engagement === "guest") &&
    text(value.displayName) && typeof value.biography === "string" &&
    typeof value.published === "boolean" && typeof value.publicPricing === "boolean" &&
    (value.bookingMode === "instant" || value.bookingMode === "approval" || value.bookingMode === "both") &&
    (value.startingPrice === null || isMoney(value.startingPrice)) &&
    (value.deposit === null || isDepositSetting(value.deposit));
}
export function isPortfolioItem(value: unknown): value is PortfolioItem {
  return record(value) && isId(value.id) && isId(value.artistId) &&
    typeof value.published === "boolean" && isId(value.assetId) && text(value.alt);
}
export function isAvailabilityBlock(value: unknown): value is AvailabilityBlock {
  return record(value) && isId(value.id) && isId(value.artistId) && isTimeRange(value.range) &&
    (value.kind === "available" || value.kind === "unavailable" || value.kind === "external-busy");
}
export function isCustomer(value: unknown): value is Customer {
  return record(value) && isId(value.id) && (value.accountId === null || isId(value.accountId)) &&
    typeof value.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email);
}
export function isOffering(value: unknown): value is SessionOffering {
  if (!record(value) || !isId(value.id) || !isId(value.artistId) || !integer(value.durationMinutes, 1)) return false;
  return (value.kind === "defined" && isMoney(value.price) && !("estimate" in value)) ||
    (value.kind === "estimated" && (value.estimate === null || isMoney(value.estimate)) && !("price" in value));
}
const bookingStatuses: readonly BookingStatus[] = ["requested", "under_review", "approved_offer", "provisional_hold", "awaiting_deposit", "confirmed", "declined", "canceled", "completed", "expired"];
export function isBooking(value: unknown): value is Booking {
  if (!record(value) || !isId(value.id) || !isId(value.artistId) || !isId(value.customerId) ||
      (value.mode !== "instant" && value.mode !== "approval") ||
      typeof value.status !== "string" || !bookingStatuses.includes(value.status as BookingStatus) ||
      !(value.slot === null || isTimeRange(value.slot))) return false;
  if (value.mode === "instant" && ["requested", "under_review", "approved_offer", "declined"].includes(value.status)) return false;
  if (["provisional_hold", "awaiting_deposit", "confirmed", "completed"].includes(value.status) && value.slot === null) return false;
  return true;
}
export const CHECKOUT_HOLD_MINUTES = 30;
export function isCheckoutHold(value: unknown): value is CheckoutHold {
  return record(value) && isId(value.bookingId) && isTimeRange(value.range) &&
    Date.parse(value.range.end) - Date.parse(value.range.start) === CHECKOUT_HOLD_MINUTES * 60000;
}
export function isReferenceAsset(value: unknown): value is ReferenceAsset {
  return record(value) && isId(value.id) && isId(value.bookingId) && typeof value.storageKey === "string" &&
    value.storageKey === "references/" + value.bookingId + "/" + value.id;
}
// Explicit projections, never spreads of a private record. Visibility depends on the linked artist.
export function publicArtist(artist: unknown): PublicArtist | null {
  if (!isArtist(artist) || artist.status !== "active" || !artist.published) return null;
  return { id: artist.id, displayName: artist.displayName, biography: artist.biography,
    startingPrice: artist.publicPricing && artist.startingPrice ? { currency: artist.startingPrice.currency, minor: artist.startingPrice.minor } : null };
}
export function publicPortfolio(item: unknown, artist: unknown): PublicPortfolio | null {
  if (!isPortfolioItem(item) || !isArtist(artist) || item.artistId !== artist.id || !item.published || !publicArtist(artist)) return null;
  return { id: item.id, artistId: item.artistId, assetId: item.assetId, alt: item.alt };
}
