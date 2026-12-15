import { useState } from 'react';
import { useGameStore, useMyPlayer } from '../store/gameStore';
import { GAME_CONFIG } from '@lottery/shared';
import socket from '../socket';

export function ItemPanel() {
  const { roomState, addNotification } = useGameStore();
  const myPlayer = useMyPlayer();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!roomState || !myPlayer) return null;
  if (roomState.phase === 'LOBBY' || roomState.phase === 'GAME_OVER') return null;

  const usesLeft = GAME_CONFIG.ITEM_USES_PER_ROUND - myPlayer.itemUsesThisRound;
  const canUseItem = usesLeft > 0 && !pending;
  const selected = myPlayer.cards.find((card) => card.id === selectedCardId);

  function handleUseItem() {
    if (!selected || !canUseItem) return;
    setPending(true);
    socket.timeout(5_000).emit('game:use_item', { cardId: selected.id }, (err, res) => {
      setPending(false);
      if (err || !res.ok) addNotification(res?.message ?? '카드 교체 응답을 받지 못했습니다.', 'error');
      else setSelectedCardId(null);
    });
  }

  return (
    <div className="bg-lottery-card rounded-lg p-2 lg:p-4 border border-lottery-panel w-full">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-white text-sm font-bold tracking-wider uppercase opacity-70">
          🃏 카드 교체
        </h2>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${canUseItem ? 'bg-blue-700 text-blue-200' : 'bg-gray-700 text-gray-500'}`}>
          남은 횟수: {usesLeft}
        </span>
      </div>

      <p className="text-xs text-gray-300 mb-1">
        {usesLeft > 0 ? '교체할 카드를 선택하세요' : '이번 라운드 교체 횟수를 모두 사용했습니다.'}
      </p>

      {/* 카드는 항상 표시 */}
      <div className="grid grid-cols-8 gap-1 mb-2">
        {myPlayer.cards.map((card) => (
          <button
            key={card.id}
            disabled={!canUseItem}
            onClick={() => canUseItem && setSelectedCardId(card.id === selectedCardId ? null : card.id)}
            className={`
              min-w-0 h-11 rounded-lg border-2 font-bold text-lg transition-all
              ${
                card.id === selectedCardId
                  ? 'bg-red-600 border-red-400 text-white scale-110'
                  : canUseItem
                  ? 'bg-lottery-dark border-lottery-panel text-white hover:border-gray-400 cursor-pointer'
                  : 'bg-lottery-dark border-lottery-panel text-gray-400 cursor-not-allowed'
              }
            `}
          >
            {card.value}
          </button>
        ))}
      </div>

      <button
        onClick={handleUseItem}
        disabled={!selected || !canUseItem}
        className={`
          w-full py-2 rounded-lg text-sm font-medium transition-all
          ${
            selected && canUseItem
              ? 'bg-blue-600 text-white hover:bg-blue-500 active:scale-95'
              : 'bg-gray-700 text-gray-500 cursor-not-allowed'
          }
        `}
      >
        카드 교체
      </button>
    </div>
  );
}
