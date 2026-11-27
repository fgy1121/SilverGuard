import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Capability = { supported: boolean; hasChinese: boolean; mayUseNetwork: boolean; queryFailed: boolean };
type SpeechState = { status: 'idle' | 'speaking' | 'paused' | 'error' | 'unsupported'; message: string };
const IDLE: SpeechState = { status: 'idle', message: '' };
let activeOwner: symbol | null = null;
let activeOnStop: (() => void) | null = null;

function chineseVoices(): SpeechSynthesisVoice[] {
  return window.speechSynthesis.getVoices().filter((voice) => /^zh([-_]|$)/i.test(voice.lang));
}

export function detectSpeechCapability(): Capability {
  if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function' || typeof SpeechSynthesisUtterance === 'undefined') {
    return { supported: false, hasChinese: false, mayUseNetwork: false, queryFailed: false };
  }
  try {
    const chinese = chineseVoices();
    return {
      supported: true,
      hasChinese: chinese.length > 0,
      mayUseNetwork: chinese.length > 0 && !chinese.some((voice) => voice.localService),
      queryFailed: false,
    };
  } catch {
    return { supported: true, hasChinese: false, mayUseNetwork: false, queryFailed: true };
  }
}

function preemptActiveSpeech() {
  const stop = activeOnStop;
  activeOwner = null;
  activeOnStop = null;
  stop?.();
  try { window.speechSynthesis?.cancel(); } catch { /* Text remains available when speech fails. */ }
}

function stopOwnedSpeech(owner: symbol) {
  if (activeOwner !== owner) return;
  const stop = activeOnStop;
  activeOwner = null;
  activeOnStop = null;
  stop?.();
  try { window.speechSynthesis?.cancel(); } catch { /* Text remains available when speech fails. */ }
}

export function useSpeech(text: string, rate: number) {
  const [capability, setCapability] = useState<Capability>(() => detectSpeechCapability());
  const [speechState, setSpeechState] = useState<SpeechState>(IDLE);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const generation = useRef(0);
  const owner = useRef(Symbol('speech-owner'));
  const mounted = useRef(true);

  useEffect(() => {
    if (!window.speechSynthesis) return;
    const update = () => setCapability(detectSpeechCapability());
    try {
      window.speechSynthesis.addEventListener('voiceschanged', update);
      update();
      return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
    } catch {
      setCapability(detectSpeechCapability());
    }
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    utteranceRef.current = null;
    stopOwnedSpeech(owner.current);
    setSpeechState(IDLE);
  }, []);

  useEffect(() => {
    const speechOwner = owner.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
      utteranceRef.current = null;
      stopOwnedSpeech(speechOwner);
    };
  }, []);

  useEffect(() => {
    stop();
  }, [text, stop]);

  const speak = useCallback(() => {
    const currentCapability = detectSpeechCapability();
    setCapability(currentCapability);
    if (!currentCapability.supported) {
      setSpeechState({ status: 'unsupported', message: '此浏览器不支持朗读。请直接阅读文字，练习仍可完整进行。' });
      return;
    }
    if (!currentCapability.hasChinese || currentCapability.queryFailed) {
      setSpeechState({ status: 'error', message: currentCapability.queryFailed ? '语音查询没有成功。请直接阅读文字，练习不受影响。' : '未检测到可确认的中文语音。请直接阅读文字，不会改用默认语音。' });
      return;
    }
    try {
      if (window.speechSynthesis.paused && utteranceRef.current && activeOwner === owner.current) {
        window.speechSynthesis.resume();
        setSpeechState({ status: 'speaking', message: currentCapability.mayUseNetwork ? '正在使用设备语音。该语音可能联网，请谨慎使用。' : '正在朗读。可随时暂停或停止。' });
        return;
      }
      preemptActiveSpeech();
      const currentGeneration = generation.current;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = rate;
      const voices = chineseVoices();
      const voice = voices.find((item) => item.localService) ?? voices[0];
      if (!voice) {
        setSpeechState({ status: 'error', message: '未检测到可确认的中文语音。请直接阅读文字，不会改用默认语音。' });
        return;
      }
      utterance.voice = voice;
      activeOwner = owner.current;
      activeOnStop = () => {
        generation.current += 1;
        utteranceRef.current = null;
        if (mounted.current) setSpeechState(IDLE);
      };
      utterance.onstart = () => {
        if (activeOwner !== owner.current || generation.current !== currentGeneration) return;
        setSpeechState({ status: 'speaking', message: currentCapability.mayUseNetwork ? '正在使用设备语音。该语音可能联网，请谨慎使用。' : '正在朗读。可随时暂停或停止。' });
      };
      utterance.onend = () => {
        if (activeOwner !== owner.current || generation.current !== currentGeneration) return;
        activeOwner = null;
        activeOnStop = null;
        utteranceRef.current = null;
        setSpeechState({ status: 'idle', message: '朗读结束。' });
      };
      utterance.onerror = (event) => {
        if (activeOwner !== owner.current || generation.current !== currentGeneration || event.error === 'canceled' || event.error === 'interrupted') return;
        activeOwner = null;
        activeOnStop = null;
        utteranceRef.current = null;
        setSpeechState({ status: 'error', message: '朗读没有成功。请直接阅读文字，练习不受影响。' });
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    } catch {
      if (activeOwner === owner.current) {
        activeOwner = null;
        activeOnStop = null;
      }
      utteranceRef.current = null;
      setSpeechState({ status: 'error', message: '朗读没有成功。请直接阅读文字，练习不受影响。' });
    }
  }, [rate, text]);

  const pause = useCallback(() => {
    if (activeOwner !== owner.current) return;
    try {
      window.speechSynthesis.pause();
      setSpeechState({ status: 'paused', message: '朗读已暂停，可继续或停止。' });
    } catch {
      setSpeechState({ status: 'error', message: '暂停没有成功，可停止后阅读文字。' });
    }
  }, []);

  const resume = useCallback(() => {
    if (activeOwner !== owner.current) return;
    try {
      window.speechSynthesis.resume();
      setSpeechState({ status: 'speaking', message: '正在继续朗读。' });
    } catch {
      setSpeechState({ status: 'error', message: '继续朗读没有成功，可停止后阅读文字。' });
    }
  }, []);

  return useMemo(() => ({ ...capability, ...speechState, speak, pause, resume, stop }), [capability, speechState, speak, pause, resume, stop]);
}
