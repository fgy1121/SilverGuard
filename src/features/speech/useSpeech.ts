import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Capability = { supported: boolean; hasChinese: boolean; mayUseNetwork: boolean };
type SpeechState = { status: 'idle' | 'speaking' | 'error' | 'unsupported'; message: string };
const IDLE: SpeechState = { status: 'idle', message: '' };

export function detectSpeechCapability(): Capability {
  if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') return { supported: false, hasChinese: false, mayUseNetwork: false };
  const voices = window.speechSynthesis.getVoices();
  const chinese = voices.filter((voice) => /^zh([-_]|$)/i.test(voice.lang));
  return {
    supported: true,
    hasChinese: chinese.length > 0,
    mayUseNetwork: chinese.length > 0 && chinese.every((voice) => !voice.localService),
  };
}

export function useSpeech(text: string, rate: number) {
  const [capability, setCapability] = useState<Capability>(() => detectSpeechCapability());
  const [speechState, setSpeechState] = useState<SpeechState>(IDLE);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!window.speechSynthesis) return;
    const update = () => setCapability(detectSpeechCapability());
    window.speechSynthesis.addEventListener('voiceschanged', update);
    update();
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);

  const stop = useCallback(() => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    utteranceRef.current = null;
    setSpeechState(IDLE);
  }, []);

  useEffect(() => () => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    utteranceRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Cancelled speech controls must reset for the new page.
    setSpeechState(IDLE);
  }, [text]);

  const speak = useCallback(() => {
    if (!capability.supported) {
      setSpeechState({ status: 'unsupported', message: '此浏览器不支持朗读。请直接阅读文字，练习仍可完整进行。' });
      return;
    }
    if (window.speechSynthesis.speaking || speechState.status === 'speaking') { stop(); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = rate;
    const voices = window.speechSynthesis.getVoices().filter((voice) => /^zh([-_]|$)/i.test(voice.lang));
    const voice = voices.find((item) => item.localService) ?? voices[0];
    if (voice) utterance.voice = voice;
    utterance.onstart = () => setSpeechState({ status: 'speaking', message: capability.mayUseNetwork ? '正在使用设备语音。该语音可能联网，请谨慎使用。' : '正在朗读。可随时停止。' });
    utterance.onend = () => setSpeechState({ status: 'idle', message: '朗读结束。' });
    utterance.onerror = () => setSpeechState({ status: 'error', message: '朗读没有成功。请直接阅读文字，练习不受影响。' });
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [capability, rate, speechState.status, stop, text]);

  return useMemo(() => ({ ...capability, ...speechState, speak, stop }), [capability, speechState, speak, stop]);
}
