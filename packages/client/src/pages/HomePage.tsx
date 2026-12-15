import { ArrowRight, BellRing, Leaf, RefreshCw, Sprout, Timer, Trees, UserRound } from 'lucide-react';
import { ThemeButton } from '../components/ThemeButton';
import { GAME_CONFIG } from '@lottery/shared';
import { useState } from 'react';
import type { GameDifficulty } from '@lottery/shared';
import { useGameStore } from '../store/gameStore';
import socket from '../socket';
import { Rules } from '../components/Rules';

const DIFFICULTY_OPTIONS: { value: GameDifficulty; label: string; description: string; Icon: typeof Sprout }[] = [
  { value: 'easy', Icon: Sprout, label: '쉬움', description: 'AI 루키는 18~28초 뒤에 도전하고 종종 계산을 틀립니다.' },
  { value: 'normal', Icon: Leaf, label: '보통', description: 'AI 챌린저는 12~20초 뒤에 도전하고 가끔 실수합니다.' },
  { value: 'hard', Icon: Trees, label: '어려움', description: 'AI 마스터는 7~13초 뒤에 도전하고 실수가 드뭅니다.' },
];

export function HomePage() {
  const { setSession, setPlayerName, playerName } = useGameStore();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [difficulty, setDifficulty] = useState<GameDifficulty>('easy');

  function handleStart() {
    setError('');
    if (!playerName.trim()) {
      setError('이름을 입력해주세요.');
      return;
    }

    setLoading(true);
    const onConnect = () => {
      cleanup();
      socket.timeout(5_000).emit('room:create', { playerName: playerName.trim(), difficulty }, (err, res) => {
        setLoading(false);
        if (err) {
          socket.disconnect();
          setError('서버 응답이 늦습니다. 다시 시도해 주세요.');
        } else if (res.ok && res.roomId && res.playerId && res.resumeToken) {
          setSession(res.playerId, res.roomId, res.resumeToken);
        } else {
          socket.disconnect();
          setError(res.message ?? '게임 생성 실패');
        }
      });
    };

    const onConnectError = () => {
      cleanup();
      socket.disconnect();
      setLoading(false);
      setError('서버에 연결할 수 없습니다. 다시 시도해 주세요.');
    };
    const connectionTimer = setTimeout(onConnectError, 5_000);

    function cleanup() {
      clearTimeout(connectionTimer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
    }

    if (socket.connected) onConnect();
    else {
      socket.once('connect', onConnect);
      socket.once('connect_error', onConnectError);
      socket.connect();
    }
  }

  const selectedDifficulty = DIFFICULTY_OPTIONS.find((option) => option.value === difficulty)!;

  return (
    <main className="welcome">
      <div className="home-tools">
        <Rules />
        <ThemeButton />
      </div>
      <div className="setup">
        <div className="intro">
          <img className="dice-art" src="/dice.svg" alt="" width="248" height="134" />
          <h1>사칙연산 <span>로또</span></h1>
          <p>AI보다 먼저 당첨번호 6개를 완성하세요!</p>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); if (!loading) handleStart(); }}>
          <label htmlFor="player-name" className="field-label">플레이어 이름</label>
          <div className="name-field">
            <UserRound size={19} aria-hidden />
            <input
              id="player-name"
              type="text"
              value={playerName}
              onChange={(event) => { setPlayerName(event.target.value); setError(''); }}
              maxLength={12}
              placeholder="이름 입력"
              autoComplete="nickname"
              required
              disabled={loading}
            />
          </div>
          <fieldset className="level-field" disabled={loading}>
            <legend className="field-label">AI 난이도</legend>
            <div className="level-picker">
              {DIFFICULTY_OPTIONS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={difficulty === value}
                  onClick={() => setDifficulty(value)}
                >
                  <Icon size={19} aria-hidden />{label}
                </button>
              ))}
            </div>
            <p className="level-description" aria-live="polite">{selectedDifficulty.description}</p>
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" disabled={loading} className="primary start">
            {loading ? '대결 준비 중...' : 'AI와 대결 시작'}
            <ArrowRight size={21} aria-hidden />
          </button>
        </form>
        <ul className="round-facts">
          <li><Timer /> 라운드 {GAME_CONFIG.ROUND_TIMEOUT_MS / 1000}초</li>
          <li><BellRing /> 입력 {GAME_CONFIG.BUZZ_TIMEOUT_MS / 1000}초</li>
          <li><RefreshCw /> 교체 {GAME_CONFIG.ITEM_USES_PER_ROUND}회</li>
        </ul>
      </div>
    </main>
  );
}
