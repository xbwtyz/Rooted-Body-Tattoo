import type {Metadata} from "next";
import {PageIntro} from "../../../../components/site/page-intro";
import {GrovePreview} from "../../../../components/demo/grove-preview";
export const metadata:Metadata={title:"Artist sanctuary preview",description:"Internal fictional artist workspace for profile, scheduling, consultations, own finances and communications."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="Artist sanctuary preview">Your proposed artist workspace. Fictional records and authorized synthetic controls only.</PageIntro><GrovePreview sanctuary/></>;}
