import { ArrowLeftRight, Layers } from 'lucide-react';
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
    <section className="exchange">
      <div className="section-title">
        <h2><Layers />내 카드</h2>
        <span>교체 {usesLeft}회 남음</span>
      </div>
      <div className="hand">
        {myPlayer.cards.map((card) => (
          <button key={card.id} className="number-card"
            disabled={!canUseItem} aria-pressed={card.id === selectedCardId}
            onClick={() => setSelectedCardId(card.id === selectedCardId ? null : card.id)}>
            {card.value}
          </button>
        ))}
      </div>
      <button className="secondary w-full" onClick={handleUseItem} disabled={!selected || !canUseItem}>
        <ArrowLeftRight size={17} />카드 교체
      </button>
    </section>
  );
}
