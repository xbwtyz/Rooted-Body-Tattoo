import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {StudioPreview} from "../../../components/demo/studio-preview";
export const metadata:Metadata={title:"Management preview"};
export default function Page(){return <><PageIntro eyebrow="Internal prototype" title="Management preview">Explore the studio console using fictional records only.</PageIntro><StudioPreview/></>;}
