import { BellRing } from 'lucide-react';
import { useGameStore, useMyPlayer } from '../store/gameStore';
import socket from '../socket';

export function BuzzerButton() {
  const { roomState, playerId } = useGameStore();
  const myPlayer = useMyPlayer();

  if (!roomState || !myPlayer) return null;

  const { phase, buzzedPlayerId, players } = roomState;
  const isBuzzed = buzzedPlayerId === playerId;
  const buzzedPlayer = players.find((player) => player.id === buzzedPlayerId);
  const canPress = phase === 'ROLLING' && myPlayer.canBuzz && buzzedPlayerId === null;
  const isOpponentBuzzed = phase === 'BUZZED' && !isBuzzed;

  function handleBuzz() {
    if (!canPress) return;
    socket.emit('game:buzz', { clientTimestamp: Date.now() });
  }

  if (isBuzzed) return null;

  return (
    <div className="buzzer-area">
      <button onClick={handleBuzz} disabled={!canPress} className="buzzer">
        <BellRing aria-hidden size={29} />
        버저
      </button>
      <p role="status">
        {isOpponentBuzzed && `${buzzedPlayer?.name ?? 'AI'}가 답을 제출하는 중...`}
        {phase === 'ROLLING' && !myPlayer.canBuzz && '시간 초과. 다음 주사위부터 다시 도전할 수 있습니다.'}
        {phase === 'LOBBY' && '게임을 준비하는 중...'}
      </p>
    </div>
  );
}
