import { useEffect, useState } from 'react';
import { Check, Contrast, Database, Trash2, Type, Volume2 } from 'lucide-react';
import { Page } from '../components/Page';
import { Modal } from '../components/Modal';
import { SourceList } from '../components/SourceList';
import { useApp } from '../app/useApp';
import { CONTENT_VERSION } from '../content/scenarios';
import { SCHEMA_VERSION } from '../db/schema';
import type { FontScale } from '../core/types';

interface BuildInfo { appVersion: string; buildId: string; builtAt: string; contentVersion: string; schemaVersion: number }
const fontOptions: { value: FontScale; label: string; sample: string }[] = [
  { value: 'large', label: '大字', sample: '看清每一步' },
  { value: 'extraLarge', label: '特大', sample: '看清每一步' },
  { value: 'largest', label: '最大', sample: '看清每一步' },
];

export function SettingsPage() {
  const app = useApp();
  const [build, setBuild] = useState<BuildInfo | null>(null);
  const [dialog, setDialog] = useState(false);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { fetch('./build-info.json').then((response) => response.ok ? response.json() : null).then(setBuild).catch(() => setBuild(null)); }, []);
  const save = async (next: typeof app.preferences) => {
    setMessage('');
    try { const result = await app.updatePreferences(next); setMessage(result === 'persisted' ? '设置已保存。' : '设置已临时应用，但未保存；刷新后不会保留。'); }
    catch { setMessage('设置没有保存成功。'); }
  };
  const removeAll = async () => {
    setDeleting(true);
    setMessage('');
    try {
      const result = await app.clearData();
      setDialog(false);
      setMessage(result === 'persisted'
        ? '本机学习记录和设置已删除。'
        : '临时页面记录已清空；本机持久化记录未删除。');
    } catch {
      setMessage('删除没有成功，本机记录和设置保持不变。请稍后再试，不要清理浏览器数据。');
    } finally {
      setDeleting(false);
    }
  };
  return <Page title="使用设置">
    <section className="settings-section card" aria-labelledby="font-title"><h2 id="font-title"><Type aria-hidden="true" /> 文字大小</h2><p>默认使用大字。选择后立即生效，可随时调整。</p><div className="font-options">{fontOptions.map((option) => <button key={option.value} type="button" className={`font-option font-${option.value}${app.preferences.fontScale === option.value ? ' selected' : ''}`} aria-pressed={app.preferences.fontScale === option.value} onClick={() => void save({ ...app.preferences, fontScale: option.value })}><span>{option.sample}</span><small>{option.label}</small>{app.preferences.fontScale === option.value && <Check aria-hidden="true" />}</button>)}</div></section>
    <section className="settings-section card" aria-labelledby="display-title"><h2 id="display-title"><Contrast aria-hidden="true" /> 显示与朗读</h2><label className="toggle-row"><input type="checkbox" checked={app.preferences.highContrast} onChange={(event) => void save({ ...app.preferences, highContrast: event.target.checked })} /><span><strong>高对比度</strong><small>加深文字与边框，不只用颜色传递信息</small></span></label><label className="toggle-row"><input type="checkbox" checked={app.preferences.familyMode} onChange={(event) => void save({ ...app.preferences, familyMode: event.target.checked })} /><span><strong>家庭陪练模式</strong><small>下次开始练习时，由长辈先选择，再与家属讨论；不收集家属信息</small></span></label><label className="range-row" htmlFor="speech-rate"><span><Volume2 aria-hidden="true" /><strong>朗读语速</strong></span><input id="speech-rate" type="range" min="0.5" max="1.5" step="0.1" value={app.preferences.speechRate} onChange={(event) => void save({ ...app.preferences, speechRate: Number(event.target.value) })} /><output htmlFor="speech-rate">{app.preferences.speechRate.toFixed(1)} 倍</output></label><p className="helper-text">朗读只在你主动点击后开始。浏览器语音可能联网；无语音时文字练习不受影响。</p></section>
    <section className="settings-section card" aria-labelledby="data-title"><h2 id="data-title"><Database aria-hidden="true" /> 本地数据</h2><p>不注册、不上传。学习记录和设置仅保存在当前浏览器；清理浏览器数据后可能丢失。</p><button className="button button-danger" type="button" onClick={() => setDialog(true)}><Trash2 aria-hidden="true" /> 删除全部学习记录和设置</button><details className="technical-info"><summary>版本与存储信息</summary><dl className="version-list"><div><dt>应用版本</dt><dd>{build?.appVersion ?? '读取中'}</dd></div><div><dt>内容版本</dt><dd>{CONTENT_VERSION}</dd></div><div><dt>存储结构版本</dt><dd>{SCHEMA_VERSION}</dd></div><div><dt>构建编号</dt><dd>{build?.buildId ?? '未读取到'}</dd></div><div><dt>构建时间</dt><dd>{build ? new Date(build.builtAt).toLocaleString('zh-CN') : '未读取到'}</dd></div><div><dt>当前存储</dt><dd>{app.storageMode === 'persistent' ? '本机持久保存' : '临时练习，刷新后不保留'}</dd></div></dl></details></section>
    {message && <p className={`notice${message.startsWith('删除没有成功') || message.startsWith('设置没有保存成功') ? ' error-text' : ''}`} role="status">{message}</p>}
    <section className="card"><h2>产品边界</h2><p>独立公益教育作品，非公安或政府官方产品。本站不鉴定真实诈骗、不代为报警，不承诺永久保存或跨设备同步。</p><p>所有练习均为本地模拟，不拨打真实电话、不发起转账。家庭陪练不收集家属信息，也不计入独立练习统计。</p></section>
    <SourceList />
    {dialog && <Modal title="确认删除全部数据？" onClose={() => { if (!deleting) setDialog(false); }}><p>这会删除当前浏览器中的练习记录和设置，无法撤销。不会影响其他网站或其他设备。</p>{deleting && <p role="status">正在删除，请稍候…</p>}<button className="button button-danger" type="button" disabled={deleting} onClick={() => { void removeAll(); }}><Trash2 aria-hidden="true" /> {deleting ? '正在删除' : '确认删除'}</button><button className="button button-secondary" type="button" disabled={deleting} onClick={() => setDialog(false)}>取消</button></Modal>}
  </Page>;
}
