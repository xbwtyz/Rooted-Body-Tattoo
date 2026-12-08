import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {AtelierImage} from "../../../components/site/atelier-image";
import {ReturningGuest} from "../../../components/demo/returning-guest";
export const metadata:Metadata={title:"Returning customer preview",description:"Internal fictional customer history and appointment-scoped recovery review; no actual login or messages."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="Returning customer preview">Review the proposed private customer and accountless appointment experience with fictional records.</PageIntro><ReturningGuest art={<AtelierImage asset="care"/>}/></>;}
