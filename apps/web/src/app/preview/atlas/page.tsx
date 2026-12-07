import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {GardenAtlas} from "../../../components/demo/garden-atlas";
export const metadata:Metadata={title:"Garden Atlas",description:"Internal responsive wireframe review of public, customer, artist and management experiences."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="The Garden Atlas">Explore the proposed structure of the studio experience before visual design is finalized.</PageIntro><GardenAtlas/></>;}
