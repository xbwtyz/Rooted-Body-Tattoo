// Synthetic, in-memory preview only. Never use this module as an auth or persistence adapter.
import { decide } from "../domain/authorization.ts";
import type { Principal } from "../domain/authorization.ts";
import { isArtist, isDepositSetting, isPortfolioItem, isAvailabilityBlock, publicArtist, publicPortfolio } from "../domain/contracts.ts";
import type { Artist, PortfolioItem, AvailabilityBlock, Booking, BookingMode, DepositSetting } from "../domain/contracts.ts";

export const demoNow = "2030-01-01T12:00:00.000Z";
export const demoManager: Principal = {kind:"management", accountId:"demo-manager", status:"active"};
export const demoArtist: Principal = {kind:"artist", accountId:"demo-account-a", artistId:"demo-artist-a", status:"active"};
export type ArtistPreview = Readonly<{artist: Artist; portfolio: PortfolioItem; block: AvailabilityBlock; request: Booking}>;
export function initialArtist(): ArtistPreview {
  const artist: Artist = {id:"demo-artist-a", accountId:"demo-account-a", status:"active", engagement:"resident", displayName:"Sample Artist A", biography:"Synthetic profile for interface review.", published:true, bookingMode:"both", publicPricing:false, startingPrice:{currency:"USD",minor:12500}, deposit:{kind:"amount",amount:{currency:"USD",minor:5000}}};
  return {artist,portfolio:{id:"demo-image-a",artistId:artist.id,published:false,assetId:"demo-artwork",alt:"Abstract leaf illustration"},block:{id:"demo-block-a",artistId:artist.id,range:{start:"2030-01-02T18:00:00.000Z",end:"2030-01-02T20:00:00.000Z"},kind:"available"},request:{id:"demo-request",artistId:artist.id,customerId:"demo-client",mode:"approval",status:"requested",slot:null}};
}
type ArtistEdit =
  | {kind:"profile"; name:string; biography:string; published:boolean}
  | {kind:"pricing"; visible:boolean}
  | {kind:"mode"; mode:BookingMode}
  | {kind:"deposit"; setting:DepositSetting}
  | {kind:"portfolio"; published:boolean}
  | {kind:"availability"; available:boolean};
export function editArtist(state: ArtistPreview, edit: ArtistEdit, principal: unknown = demoArtist): ArtistPreview {
  if (!edit || typeof edit !== "object") return state;
  const a=state.artist;
  const target={kind:"artist",artist:a};
  switch(edit.kind) {
    case "profile": {
      if(decide(principal,"artist.profile.edit",target,demoNow)!=="allow-intent") return state;
      if(typeof edit.name!=="string") return state;
      const artist={...a,displayName:edit.name.trim(),biography:edit.biography,published:edit.published};
      return isArtist(artist) && artist.displayName.length<=100 && artist.biography.length<=1000 ? {...state,artist}:state;
    }
    case "pricing": {
      if(decide(principal,"artist.pricing.edit",target,demoNow)!=="allow-intent") return state;
      const artist={...a,publicPricing:edit.visible};return isArtist(artist)?{...state,artist}:state;
    }
    case "mode": {
      if(decide(principal,"artist.booking-mode.edit",target,demoNow)!=="allow-intent") return state;
      const artist={...a,bookingMode:edit.mode};return isArtist(artist)?{...state,artist}:state;
    }
    case "deposit":
      return decide(principal,"artist.deposit.edit",target,demoNow)==="allow-intent" && isDepositSetting(edit.setting) ? {...state,artist:{...a,deposit:edit.setting}}:state;
    case "portfolio": {
      const portfolio={...state.portfolio,published:edit.published};
      return decide(principal,"portfolio.edit",{kind:"portfolio",artist:a,item:state.portfolio},demoNow)==="allow-intent" && isPortfolioItem(portfolio)?{...state,portfolio}:state;
    }
    case "availability": {
      if(typeof edit.available!=="boolean") return state;
      const block: AvailabilityBlock={...state.block,kind:edit.available?"available":"unavailable"};
      return decide(principal,"availability.edit",{kind:"availability",artist:a,block:state.block},demoNow)==="allow-intent" && isAvailabilityBlock(block)?{...state,block}:state;
    }
    default:return state;
  }
}
export function publicPreview(state: ArtistPreview) {return publicArtist(state.artist);}
export function publicArtworkPreview(state: ArtistPreview) {return publicPortfolio(state.portfolio,state.artist);}
export function initialStudio(): readonly Artist[] {
  const a=initialArtist().artist;
  return [a,{...a,id:"demo-artist-b",accountId:"demo-account-b",displayName:"Sample Artist B",engagement:"guest"}];
}
export function inviteSample(artists: readonly Artist[], principal: unknown=demoManager): readonly Artist[] {
  if(decide(principal,"artist.invite",{kind:"studio"},demoNow)!=="allow-intent" || artists.some(a=>a.id==="demo-invitation"))return artists;
  return [...artists,{...initialArtist().artist,id:"demo-invitation",accountId:"demo-invited-account",displayName:"Sample Invitation",status:"invited",published:false,publicPricing:false,startingPrice:null,deposit:null}];
}
export function deactivateSample(artists: readonly Artist[], id: string, principal: unknown=demoManager): readonly Artist[] {
  const target=artists.find(a=>a.id===id);
  if(!target || decide(principal,"artist.deactivate",{kind:"artist",artist:target},demoNow)!=="allow-intent")return artists;
  return artists.map(a=>a.id===id?{...a,status:"deactivated"}:a);
}
export const sampleMetrics = {inquiries:8, confirmed:3, cancellations:1, sampleReceivedMinor:7500} as const;
