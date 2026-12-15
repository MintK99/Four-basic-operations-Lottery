import { ThemeButton } from '../components/ThemeButton';
import { RotateCcw, Trophy, Flag } from 'lucide-react';
import './game.css';
import { useGameStore } from '../store/gameStore';
import { useRef } from 'react';
import { LogOut, SlidersHorizontal } from 'lucide-react';
import { Rules } from '../components/Rules';
import { WinningNumbers } from '../components/WinningNumbers';
import { DicePanel } from '../components/DicePanel';
import { TimerBar } from '../components/TimerBar';
import { PlayerList } from '../components/PlayerList';
import { BuzzerButton } from '../components/BuzzerButton';
import { FormulaBuilder } from '../components/FormulaBuilder';
import { ItemPanel } from '../components/ItemPanel';
import socket from '../socket';

const DIFFICULTY_LABEL = {
  easy: '쉬움',
  normal: '보통',
  hard: '어려움',
} as const;

export function GamePage() {
  const { roomState, playerId, reset, addNotification } = useGameStore();
  const leaveDialog = useRef<HTMLDialogElement>(null);

  function leaveGame() {
    socket.emit('room:leave');
    reset();
    socket.disconnect();
  }

  function restart() {
    socket.timeout(5_000).emit('game:start', (err, res) => {
      if (err || !res.ok) addNotification(res?.message ?? '게임을 시작하지 못했습니다.', 'error');
    });
  }

  if (!roomState) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="animate-pulse">AI 대결 준비 중...</p>
      </div>
    );
  }

  const { phase, winner, players, hostId, difficulty } = roomState;
  const isHost = playerId === hostId;

  if (phase === 'GAME_OVER' && winner) {
    const winnerPlayer = players.find((player) => player.id === winner);
    const isMe = winner === playerId;

    return (
      <main className="result">
        <img src="/dice.svg" className="dice-art" alt="" width="248" height="134" />
        <h1>{isMe ? '승리!' : 'AI 승리'}</h1>
        <p>
          {isMe
            ? 'AI보다 먼저 6개의 당첨번호를 완성했습니다.'
            : `${winnerPlayer?.name ?? 'AI'}가 먼저 6개의 당첨번호를 완성했습니다.`}
        </p>
        <div className="final-score">
          {isMe ? <Trophy size={22} /> : <Flag size={22} />}
          나 {players.find(player => player.id === playerId)?.completedNumbers.length} : {players.find(player => player.isBot)?.completedNumbers.length} AI
        </div>
        <div className="result-actions">
          {isHost && (
            <button onClick={restart} className="primary">
              <RotateCcw size={18} /> 같은 난이도로 다시 시작
            </button>
          )}
          <button onClick={leaveGame} className="secondary">난이도 선택</button>
        </div>
      </main>
    );
  }

  return (
    <main className="game-board">
      <header className="board-header">
        <h1><img src="/dice.svg" alt="" width="58" height="32" />사칙연산 로또</h1>
        <div className="tools">
          <button aria-label="난이도 변경" title="난이도 변경" onClick={() => leaveDialog.current?.showModal()} className="tool-button">
            <SlidersHorizontal size={16} /> {DIFFICULTY_LABEL[difficulty]}
          </button>
          <Rules />
          <ThemeButton />
          <button title="나가기" aria-label="나가기" className="tool-button" onClick={() => leaveDialog.current?.showModal()}>
            <LogOut size={19} />
          </button>
        </div>
      </header>
      <dialog ref={leaveDialog} className="game-dialog" aria-label="대결 종료 확인">
        <h2 className="text-lg font-bold mb-3">현재 대결을 끝낼까요?</h2>
        <p className="text-sm leading-6">지금 점수는 저장되지 않습니다. 처음 화면에서 난이도를 다시 선택할 수 있습니다.</p>
        <div className="flex gap-3 mt-6 text-sm">
          <button className="secondary flex-1" onClick={() => leaveDialog.current?.close()}>계속하기</button>
          <button className="primary flex-1" onClick={leaveGame}>나가서 난이도 선택</button>
        </div>
      </dialog>
      <div className="play-area">
        <section className="round-info" aria-label="라운드 정보">
          <WinningNumbers />
          <DicePanel />
          <TimerBar />
          {phase === 'LOBBY' && isHost && <button onClick={restart} className="primary">게임 시작</button>}
        </section>
        <div className="play-controls">
          <BuzzerButton />
          <FormulaBuilder />
          <ItemPanel key={roomState.roundTimerEnd} />
        </div>
        <PlayerList />
      </div>
    </main>
  );
}
