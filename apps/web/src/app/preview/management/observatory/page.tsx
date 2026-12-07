import type {Metadata} from "next";
import {PageIntro} from "../../../../components/site/page-intro";
import {KeeperObservatory} from "../../../../components/demo/keeper-observatory";
export const metadata:Metadata={title:"Keeper observatory preview",description:"Internal fictional management dashboard, scoped operational cases and studio reporting."};
export default function Page(){return <><PageIntro eyebrow="Internal design review" title="Keeper observatory preview">Review studio operations using qualified fictional records and purpose-limited access.</PageIntro><KeeperObservatory/></>;}
