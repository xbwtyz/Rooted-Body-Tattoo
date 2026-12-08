import type {Metadata} from "next";
import Link from "next/link";
import {PageIntro} from "../../../components/site/page-intro";
import {ArtistPreview} from "../../../components/demo/artist-preview";
export const metadata:Metadata={title:"Artist portal preview", description: "Synthetic artist portal for exploring profile, availability and booking controls."};
export default function Page(){return <><PageIntro eyebrow="Internal prototype" title="Artist portal preview">Explore the artist experience using fictional records only.</PageIntro><p><Link prefetch={false} href="/preview/artist/sanctuary">Open artist sanctuary preview</Link></p><p><Link prefetch={false} href="/preview/artist/grove">Explore the Artist’s Grove</Link></p><ArtistPreview/></>;}
