import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {StudioPreview} from "../../../components/demo/studio-preview";
export const metadata:Metadata={title:"Management preview", description: "Synthetic studio management console. No real customer or financial records."};
export default function Page(){return <><PageIntro eyebrow="Internal prototype" title="Management preview">Explore the studio console using fictional records only.</PageIntro><StudioPreview/></>;}
