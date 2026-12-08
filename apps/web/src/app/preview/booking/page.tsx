import type {Metadata} from "next";
import {PageIntro} from "../../../components/site/page-intro";
import {AtelierImage} from "../../../components/site/atelier-image";
import {VisitorJourney} from "../../../components/demo/visitor-journey";
export const metadata:Metadata={title:"Guided booking preview",description:"Internal guided fictional instant and approval booking experience with no real transactions."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="Guided booking preview">Explore the proposed booking journey with fictional data and qualified synthetic state transitions.</PageIntro><VisitorJourney art={{session:<AtelierImage asset="session"/>,quote:<AtelierImage asset="quote"/>,reservation:<AtelierImage asset="reservation"/>,care:<AtelierImage asset="care"/>}}/></>;}
