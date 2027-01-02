import { useEffect, useRef, useState } from 'react';
import { fetchAppleMusicToken } from '../../api';
import { useStore } from '../../store';

declare global {
  interface Window {
    MusicKit: {
      configure(config: { developerToken: string; app: { name: string; build: string } }): Promise<void>;
      getInstance(): MusicKitInstance;
    };
  }
}

export interface MusicKitInstance {
  isAuthorized: boolean;
  currentPlaybackDuration: number;
  authorize(): Promise<void>;
  setQueue(opts: { songs: string[]; startPlaying?: boolean }): Promise<void>;
  play(): Promise<void>;
  pause(): void;
  addEventListener(event: string, handler: (e: { state: number }) => void): void;
  removeEventListener(event: string, handler: (e: { state: number }) => void): void;
}

let setup: Promise<MusicKitInstance> | null = null;

function configureMusicKit() {
  // 초기화는 인증 팝업을 띄우지 않는다. 기존 연결 복원과 버튼 클릭이 겹치면 같은 요청을 쓴다.
  setup ??= fetchAppleMusicToken().then(async ({ token }) => {
    await window.MusicKit.configure({
      developerToken: token,
      app: { name: 'Caro', build: '1.0' },
    });
    return window.MusicKit.getInstance();
  }).catch(error => {
    setup = null;
    throw error;
  });
  return setup;
}

function syncAuthorization(mk: MusicKitInstance) {
  if (mk.isAuthorized) localStorage.setItem('apple_music_linked', '1');
  else localStorage.removeItem('apple_music_linked');
  useStore.getState().setMusicKit(mk.isAuthorized ? mk : null);
}

export function useAppleMusicLink() {
  const { authToken, musicKit } = useStore();
  const pending = useRef(false);
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    if (!authToken || localStorage.getItem('apple_music_linked') !== '1') return;
    let active = true;
    function restore() {
      configureMusicKit().then(mk => {
        if (active) syncAuthorization(mk);
      }).catch(error => console.warn('MusicKit restore failed:', error));
    }
    if (window.MusicKit) restore();
    else document.addEventListener('musickitloaded', restore, { once: true });
    return () => {
      active = false;
      document.removeEventListener('musickitloaded', restore);
    };
  }, [authToken]);

  useEffect(() => {
    if (!musicKit) return;
    const sync = () => syncAuthorization(musicKit);
    musicKit.addEventListener('authorizationStatusDidChange', sync);
    return () => musicKit.removeEventListener('authorizationStatusDidChange', sync);
  }, [musicKit]);

  async function handleAppleLink() {
    if (!authToken) { alert('로그인 후 이용할 수 있습니다.'); return; }
    if (pending.current || musicKit?.isAuthorized) return;
    if (!window.MusicKit) { alert('Apple Music을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'); return; }
    pending.current = true;
    setLinking(true);
    try {
      const mk = await configureMusicKit();
      if (authToken !== useStore.getState().authToken) return;
      if (!mk.isAuthorized) await mk.authorize();
      if (authToken === useStore.getState().authToken) syncAuthorization(mk);
    } catch (error) {
      console.warn('Apple Music link failed:', error);
    } finally {
      pending.current = false;
      setLinking(false);
    }
  }

  return { appleLinked: !!musicKit?.isAuthorized, linking, handleAppleLink };
}
