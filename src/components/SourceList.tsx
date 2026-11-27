import { ExternalLink } from 'lucide-react';
import { SOURCES } from '../content/sources';

export function SourceList({ ids }: { ids?: string[] }) {
  const sources = ids ? SOURCES.filter((source) => ids.includes(source.id)) : SOURCES;
  return <section className="source-section" aria-labelledby="sources-title">
    <h2 id="sources-title">官方信息来源</h2>
    <p className="helper-text">以下链接会离开本站，由你自行决定是否打开。内容版本：2026-11-27；最近核验：2026-11-27。</p>
    <ul className="source-list">
      {sources.map((source) => <li key={source.id}>
        <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}<ExternalLink aria-hidden="true" /></a>
        <p>{source.organization} · 发布：{source.publishedAt} · 核验：{source.verifiedAt}</p>
        {source.replacementFor && <p className="helper-text">{source.replacementFor}</p>}
      </li>)}
    </ul>
  </section>;
}
