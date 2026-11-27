import { Component, type ReactNode } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from './AppContext';
import { useApp } from './useApp';
import { AppShell } from './AppShell';
import { HomePage } from '../pages/HomePage';
import { ScenariosPage } from '../pages/ScenariosPage';
import { PracticePage } from '../pages/PracticePage';
import { ReviewPage } from '../pages/ReviewPage';
import { HelpPage } from '../pages/HelpPage';
import { SettingsPage } from '../pages/SettingsPage';
import { ActionCardPage } from '../pages/ActionCardPage';
import { NotFoundPage } from '../pages/NotFoundPage';

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.setState({ failed: true }); }
  render() {
    if (this.state.failed) return <main className="page"><h1>页面暂时无法显示</h1><p>你的本地练习记录没有被删除。请刷新页面重试。</p><button className="button" type="button" onClick={() => window.location.reload()}>重新加载</button></main>;
    return this.props.children;
  }
}

function AppRoutes() {
  const { ready } = useApp();
  if (!ready) return <main className="page loading" aria-live="polite">正在读取本机学习记录…</main>;
  return <Routes>
    <Route element={<AppShell />}>
      <Route index element={<HomePage />} />
      <Route path="scenarios" element={<ScenariosPage />} />
      <Route path="practice/:scenarioId" element={<PracticePage />} />
      <Route path="review" element={<ReviewPage />} />
      <Route path="help" element={<HelpPage />} />
      <Route path="action-card" element={<ActionCardPage />} />
      <Route path="settings" element={<SettingsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes>;
}

export function App() {
  return <ErrorBoundary><HashRouter><AppProvider><AppRoutes /></AppProvider></HashRouter></ErrorBoundary>;
}
