import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Capability = { supported: boolean; hasChinese: boolean; mayUseNetwork: boolean };
type SpeechState = { status: 'idle' | 'speaking' | 'paused' | 'error' | 'unsupported'; message: string };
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
  const generation = useRef(0);

  useEffect(() => {
    if (!window.speechSynthesis) return;
    const update = () => setCapability(detectSpeechCapability());
    window.speechSynthesis.addEventListener('voiceschanged', update);
    update();
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    utteranceRef.current = null;
    try { window.speechSynthesis?.cancel(); } catch { /* Text remains available when speech fails. */ }
    setSpeechState(IDLE);
  }, []);

  useEffect(() => () => {
    generation.current += 1;
    try { window.speechSynthesis?.cancel(); } catch { /* Text remains available when speech fails. */ }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Page changes must cancel stale speech and reset controls.
    stop();
  }, [text, stop]);

  const speak = useCallback(() => {
    if (!capability.supported) {
      setSpeechState({ status: 'unsupported', message: '此浏览器不支持朗读。请直接阅读文字，练习仍可完整进行。' });
      return;
    }
    try {
      if (window.speechSynthesis.paused && utteranceRef.current) {
        window.speechSynthesis.resume();
        setSpeechState({ status: 'speaking', message: capability.mayUseNetwork ? '正在使用设备语音。该语音可能联网，请谨慎使用。' : '正在朗读。可随时暂停或停止。' });
        return;
      }
      stop();
      const currentGeneration = generation.current;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = rate;
      const voices = window.speechSynthesis.getVoices().filter((voice) => /^zh([-_]|$)/i.test(voice.lang));
      const voice = voices.find((item) => item.localService) ?? voices[0];
      if (voice) utterance.voice = voice;
      utterance.onstart = () => {
        if (generation.current !== currentGeneration) return;
        setSpeechState({ status: 'speaking', message: capability.mayUseNetwork ? '正在使用设备语音。该语音可能联网，请谨慎使用。' : '正在朗读。可随时暂停或停止。' });
      };
      utterance.onend = () => {
        if (generation.current !== currentGeneration) return;
        utteranceRef.current = null;
        setSpeechState({ status: 'idle', message: '朗读结束。' });
      };
      utterance.onerror = (event) => {
        if (generation.current !== currentGeneration || event.error === 'canceled' || event.error === 'interrupted') return;
        utteranceRef.current = null;
        setSpeechState({ status: 'error', message: '朗读没有成功。请直接阅读文字，练习不受影响。' });
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    } catch {
      utteranceRef.current = null;
      setSpeechState({ status: 'error', message: '朗读没有成功。请直接阅读文字，练习不受影响。' });
    }
  }, [capability, rate, stop, text]);

  const pause = useCallback(() => {
    try {
      window.speechSynthesis.pause();
      setSpeechState({ status: 'paused', message: '朗读已暂停，可继续或停止。' });
    } catch {
      setSpeechState({ status: 'error', message: '暂停没有成功，可停止后阅读文字。' });
    }
  }, []);

  const resume = useCallback(() => {
    try {
      window.speechSynthesis.resume();
      setSpeechState({ status: 'speaking', message: '正在继续朗读。' });
    } catch {
      setSpeechState({ status: 'error', message: '继续朗读没有成功，可停止后阅读文字。' });
    }
  }, []);

  return useMemo(() => ({ ...capability, ...speechState, speak, pause, resume, stop }), [capability, speechState, speak, pause, resume, stop]);
}
