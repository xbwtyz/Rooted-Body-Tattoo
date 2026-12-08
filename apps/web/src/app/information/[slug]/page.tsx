import type {Metadata} from "next";
import Link from "next/link";
import {notFound} from "next/navigation";
import {PageIntro} from "../../../components/site/page-intro";
import {publicContent} from "../../../content/public-repository";
import {AtelierImage} from "../../../components/site/atelier-image";
export const dynamicParams=false;
export function generateStaticParams(){return publicContent.guidance().map(a=>({slug:a.slug}));}
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{const article=publicContent.article((await params).slug);return {title:article?.title??"Information not found",description:article?`${article.title} — ${article.status==="placeholder"?"Preview awaiting studio-approved content.":article.intro}`:"Information unavailable in this preview."};}
export default async function InformationArticle({params}:Props){
 const article=publicContent.article((await params).slug);if(!article)notFound();
 return <div className="public-content public-article"><Link href="/information">All information</Link><PageIntro eyebrow="Studio guidance" title={article.title}>{article.intro}</PageIntro>{article.status==="placeholder"&&<aside className="notice"><strong>Content awaiting studio approval</strong><p>This page contains placeholders, not medical guidance or studio policy.</p></aside>}<div className="guidance-sections">{article.sections.map((section,i)=><section key={i} className="surface"><h2>{section.heading}</h2><p>{section.body}</p></section>)}</div><AtelierImage asset="corner" className="atelier-article-ornament"/></div>;
}
