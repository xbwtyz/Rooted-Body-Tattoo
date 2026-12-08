import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {BrandLogo} from "../../../components/site/brand-image";
import {ColorOfArt} from "../../../components/demo/color-of-art";
export const metadata:Metadata={title:"The Color of Art",description:"Internal botanical visual design system and accessible interaction review."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="The Color of Art">A proposed visual language for Rooted Body. Fictional data only; no live actions.</PageIntro><ColorOfArt logo={<BrandLogo/>}/></>;}
