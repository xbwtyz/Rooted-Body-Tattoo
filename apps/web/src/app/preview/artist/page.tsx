import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {ArtistPreview} from "../../../components/demo/artist-preview";
export const metadata:Metadata={title:"Artist portal preview", description: "Synthetic artist portal for exploring profile, availability and booking controls."};
export default function Page(){return <><PageIntro eyebrow="Internal prototype" title="Artist portal preview">Explore the artist experience using fictional records only.</PageIntro><ArtistPreview/></>;}
