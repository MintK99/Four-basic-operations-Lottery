import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GAME_CONFIG } from '@lottery/shared';
import { useGameStore } from '../store/gameStore';

export function TimerBar() {
  const roomState = useGameStore((s) => s.roomState);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(interval);
  }, []);

  if (!roomState) return null;

  const { buzzTimerEnd, roundTimerEnd, phase } = roomState;

  const typing = phase === 'BUZZED';
  const end = typing ? buzzTimerEnd : roundTimerEnd;
  if (!end) return null;

  const duration = typing ? GAME_CONFIG.BUZZ_TIMEOUT_MS : GAME_CONFIG.ROUND_TIMEOUT_MS;
  const remaining = Math.min(duration, Math.max(0, end - now));
  const seconds = Math.ceil(remaining / 1000);

  return (
    <div className={seconds <= (typing ? 5 : 10) ? 'timer urgent' : 'timer'}>
      <div className="timer-label">
        <h2><Timer /><span>{typing ? '수식 입력 시간' : '라운드 시간'}</span></h2>
        <strong>{seconds}s</strong>
      </div>
      <div className="track">
        <div style={{ width: `${remaining * 100 / duration}%` }} />
      </div>
    </div>
  );
}
