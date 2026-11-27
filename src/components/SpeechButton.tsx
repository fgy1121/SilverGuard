import { Volume2, Square } from 'lucide-react';
import { useSpeech } from '../features/speech/useSpeech';

export function SpeechButton({ text, rate }: { text: string; rate: number }) {
  const speech = useSpeech(text, rate);
  return <div className="speech-control">
    <button className="button button-secondary" type="button" onClick={speech.speak} aria-label={speech.status === 'speaking' ? '停止朗读' : '朗读本页'}>
      {speech.status === 'speaking' ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
      {speech.status === 'speaking' ? '停止朗读' : '朗读本页'}
    </button>
    {!speech.supported && <p className="helper-text">此浏览器不支持朗读，可直接阅读文字。</p>}
    {speech.supported && !speech.hasChinese && <p className="helper-text">未检测到中文语音，请直接阅读文字。</p>}
    {speech.mayUseNetwork && <p className="helper-text">设备中文语音可能联网；不会朗读任何私人信息。</p>}
    {speech.message && <p className="helper-text" role="status">{speech.message}</p>}
  </div>;
}
