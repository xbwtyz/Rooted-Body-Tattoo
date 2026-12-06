import type {Metadata} from "next";
import {PageIntro} from "../../../../components/site/page-intro";
import {GrovePreview} from "../../../../components/demo/grove-preview";
export const metadata:Metadata={title:"The Artist's Grove",description:"A fictional artist session and versioned settings editor for internal interface qualification."};
export default function Page(){return <><PageIntro eyebrow="Internal prototype" title="The Artist's Grove">Review and commit fictional artist settings in an isolated session simulation.</PageIntro><GrovePreview/></>;}
