// Provider-independent read-only public content adapter.
import {listProfiles,findProfile} from "./public-artists.ts";
import {listGuidance,findGuidance} from "./public-guidance.ts";
import type {PublicProfile} from "./public-artists.ts";
import type {PublicGuidance} from "./public-guidance.ts";
export interface PublicContentRepository{
 artists():readonly PublicProfile[];
 artist(slug:string):PublicProfile|null;
 guidance():readonly PublicGuidance[];
 article(slug:string):PublicGuidance|null;
}
export const publicContent:PublicContentRepository={artists:listProfiles,artist:findProfile,guidance:listGuidance,article:findGuidance};
