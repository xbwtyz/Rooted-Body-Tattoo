import type {Metadata} from "next";
import Link from "next/link";
import {PageIntro} from "../../components/site/page-intro";
import {Surface} from "../../components/ui/surface";
import {publicContent} from "../../content/public-repository";
export const metadata:Metadata={title:"Information", description: "Studio information, tattoo preparation, aftercare and FAQ page previews."};
export default function Information(){
 return <div className="public-content public-information"><PageIntro eyebrow="Studio guidance" title="Information">Preparation, aftercare, FAQs and studio information will be available after studio review.</PageIntro><div className="section-grid">{publicContent.guidance().map(article=><Surface key={article.slug}><h2>{article.title}</h2><p>{article.intro}</p><p className="preview-copy">{article.status==="placeholder"?"Content awaiting approval":"Studio-approved content"}</p><Link href={"/information/"+article.slug}>Explore {article.title.toLowerCase()}</Link></Surface>)}</div></div>;
}
