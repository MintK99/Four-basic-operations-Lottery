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
      <div className="flex items-center justify-center h-screen text-white">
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
      <div className="flex flex-col items-center justify-center h-screen gap-6 bg-lottery-dark px-4 text-center">
        <div className="text-6xl">{isMe ? '★' : '×'}</div>
        <h1 className={`text-4xl font-black ${isMe ? 'text-lottery-gold' : 'text-red-400'}`}>
          {isMe ? '승리!' : 'AI 승리'}
        </h1>
        <p className="text-gray-400">
          {isMe
            ? 'AI보다 먼저 6개의 당첨번호를 완성했습니다.'
            : `${winnerPlayer?.name ?? 'AI'}가 먼저 6개의 당첨번호를 완성했습니다.`}
        </p>
        <div className="flex gap-3 mt-4">
          {isHost && (
            <button
              onClick={restart}
              className="px-6 py-3 bg-lottery-gold text-lottery-dark font-bold rounded-xl hover:brightness-110 transition-all"
            >
              같은 난이도로 다시 시작
            </button>
          )}
          <button
            onClick={leaveGame}
            className="px-6 py-3 bg-gray-700 text-white font-medium rounded-xl hover:bg-gray-600 transition-all"
          >
            난이도 선택
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="game-board min-h-screen bg-lottery-dark text-white p-2 lg:p-4">
      <header className="flex items-center justify-between gap-1 mb-2 lg:mb-4 max-w-6xl mx-auto">
        <h1 className="text-lottery-gold font-black text-sm sm:text-lg">사칙연산 로또</h1>
        <div className="flex items-center gap-2 sm:gap-4">
          <button aria-label="난이도 변경" title="난이도 변경" onClick={() => leaveDialog.current?.showModal()}
            className="flex items-center gap-1.5 py-2 text-sm font-bold text-lottery-gold">
            <SlidersHorizontal size={16} /> {DIFFICULTY_LABEL[difficulty]}
          </button>
          <Rules />
          <button title="나가기" aria-label="나가기" className="p-2 text-gray-300 hover:text-white"
            onClick={() => leaveDialog.current?.showModal()}>
            <LogOut size={19} />
          </button>
        </div>
      </header>
      <dialog ref={leaveDialog} className="game-dialog" aria-label="대결 종료 확인">
        <h2 className="text-lg text-lottery-gold font-bold mb-3">현재 대결을 끝낼까요?</h2>
        <p className="text-sm leading-6 text-gray-300">지금 점수는 저장되지 않습니다. 처음 화면에서 난이도를 다시 선택할 수 있습니다.</p>
        <div className="flex gap-3 mt-6 text-sm font-bold">
          <button className="flex-1 py-3 bg-gray-700 rounded-lg" onClick={() => leaveDialog.current?.close()}>계속하기</button>
          <button className="flex-1 py-3 bg-lottery-gold text-lottery-dark rounded-lg" onClick={leaveGame}>나가서 난이도 선택</button>
        </div>
      </dialog>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 lg:gap-4 max-w-6xl mx-auto">
        <div className="round-info flex flex-col gap-2 lg:gap-4">
          <WinningNumbers />
          <DicePanel />
          <TimerBar />
          {phase === 'LOBBY' && isHost && (
            <button
              onClick={restart}
              className="py-3 bg-lottery-gold text-lottery-dark font-black rounded-xl hover:brightness-110 transition-all"
            >
              게임 시작
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2 lg:gap-4 items-center justify-start min-w-0">
          <BuzzerButton />
          <FormulaBuilder />
          <ItemPanel key={roomState.roundTimerEnd} />
        </div>

        <div>
          <PlayerList />
        </div>
      </div>
    </div>
  );
}
