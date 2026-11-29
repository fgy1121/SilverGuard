import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { useSpeech } from '../features/speech/useSpeech';

export function SpeechButton({ text, rate, label = '本页' }: { text: string; rate: number; label?: string }) {
  const speech = useSpeech(text, rate);
  const active = speech.status === 'speaking' || speech.status === 'paused';
  return <div className="speech-control">
    {active ? <>
      {speech.status === 'speaking'
        ? <button className="button button-secondary" type="button" onClick={speech.pause}><Pause aria-hidden="true" /> 暂停朗读</button>
        : <button className="button button-secondary" type="button" onClick={speech.resume}><Play aria-hidden="true" /> 继续朗读</button>}
      <button className="button button-quiet" type="button" onClick={speech.stop}><Square aria-hidden="true" /> 停止</button>
    </> : <button className="button button-secondary" type="button" onClick={speech.speak}><Volume2 aria-hidden="true" /> {speech.status === 'error' ? '重新朗读' : `朗读${label}`}</button>}
    {!speech.supported && <p className="helper-text">此浏览器不支持朗读，可直接阅读文字。</p>}
    {speech.supported && speech.queryFailed && <p className="helper-text">语音查询没有成功，请直接阅读文字。</p>}
    {speech.supported && !speech.queryFailed && !speech.hasChinese && <p className="helper-text">未检测到中文语音，请直接阅读文字。</p>}
    {speech.mayUseNetwork && <p className="helper-text">设备中文语音可能联网；不会朗读任何私人信息。点击朗读即表示你已知晓。</p>}
    {speech.supported && <p className="helper-text">如果听不到声音，请关闭手机静音模式并调高媒体音量。</p>}
    {speech.message && <p className="helper-text" role="status">{speech.message}</p>}
  </div>;
}
