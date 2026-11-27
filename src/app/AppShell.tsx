import { useEffect } from 'react';
import { BookOpen, Home, LifeBuoy, Settings, TrendingUp } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useApp } from './useApp';

const navigation = [
  { to: '/', label: '首页', icon: Home, end: true },
  { to: '/scenarios', label: '情景', icon: BookOpen },
  { to: '/review', label: '成长', icon: TrendingUp },
  { to: '/help', label: '求助', icon: LifeBuoy },
];

export function AppShell() {
  const location = useLocation();
  const { preferences, storageMessage } = useApp();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [location.pathname]);
  return <div className={`app font-${preferences.fontScale}${preferences.highContrast ? ' high-contrast' : ''}`} data-font-scale={preferences.fontScale}>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault();
      const main = document.getElementById('main-content');
      main?.focus();
      main?.scrollIntoView({ block: 'start' });
    }}>跳到主要内容</a>
    {storageMessage && <div className="storage-warning storage-warning-top" role="alert">{storageMessage}</div>}
    <header className="site-header">
      <NavLink to="/" className="brand" aria-label="银龄守护首页"><span className="brand-mark" aria-hidden="true">护</span><span>银龄守护</span></NavLink>
      <NavLink to="/settings" className="header-settings"><Settings aria-hidden="true" /><span>使用设置</span></NavLink>
    </header>
    <Outlet />
    <nav className="bottom-nav" aria-label="主要导航">
      {navigation.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end}>
        <Icon aria-hidden="true" /><span>{label}</span>
      </NavLink>)}
    </nav>
  </div>;
}
