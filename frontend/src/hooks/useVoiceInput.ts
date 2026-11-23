import { useState, useEffect, useRef, useCallback } from 'react';
import type { UserLanguage } from '../types/settings';

// A API de reconhecimento de fala não faz parte da lib DOM do TypeScript.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

// Safari uses the webkit-prefixed version
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const LANG_MAP: Record<UserLanguage, string> = {
  'pt-BR': 'pt-BR',
  'en-US': 'en-US',
};

interface UseVoiceInputOptions {
  onTranscript: (text: string) => void;
  language: UserLanguage;
}

export function useVoiceInput({ onTranscript, language }: UseVoiceInputOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const resetState = () => {
    clearTimer();
    setIsRecording(false);
    setDuration(0);
  };

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    resetState();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useCallback(() => {
    if (!isSupported) return;
    setError(null);

    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionAPI = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) return;
    const recognition = new SpeechRecognitionAPI();
    recognition.lang = LANG_MAP[language];
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onstart = () => {
      setIsRecording(true);
      setDuration(0);
      timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);
    };

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      onTranscript(transcript);
      resetState();
    };

    recognition.onerror = (event) => {
      if (event.error !== 'aborted') setError(event.error);
      resetState();
    };

    recognition.onend = () => {
      resetState();
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isSupported, language, onTranscript]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      clearTimer();
    };
  }, []);

  return { isSupported, isRecording, duration, error, start, stop };
}

export function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
