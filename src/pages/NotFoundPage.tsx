import { Link } from 'react-router-dom';
import { Page } from '../components/Page';

export function NotFoundPage() {
  return <Page title="这个页面不存在"><p>你可以返回首页，或从情景库重新选择练习。</p><div className="button-row"><Link className="button button-primary" to="/">返回首页</Link><Link className="button button-secondary" to="/scenarios">查看情景库</Link></div></Page>;
}
