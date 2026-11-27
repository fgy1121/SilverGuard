import { useEffect, useRef, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

export function Page({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [title]);
  return <>
    <main id="main-content" className="page" tabIndex={-1}>
      <div className="page-heading">
        <div>
          <p className="eyebrow"><ShieldCheck aria-hidden="true" /> 安全练习 · 无需注册</p>
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
        </div>
        {actions}
      </div>
      {children}
    </main>
  </>;
}
