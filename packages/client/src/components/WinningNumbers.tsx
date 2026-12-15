import { Check, Ticket } from 'lucide-react';
import { useGameStore, useMyPlayer } from '../store/gameStore';

export function WinningNumbers() {
  const roomState = useGameStore((s) => s.roomState);
  const myPlayer = useMyPlayer();
  if (!roomState) return null;

  const { winningNumbers } = roomState;

  return (
    <div className="winning">
      <h2><Ticket />당첨 번호</h2>
      <div className="winning-row">
        {winningNumbers.map((num) => {
          const completed = myPlayer?.completedNumbers.includes(num);
          return (
            <div key={num} className={completed ? 'ball line-through' : 'ball'}
              aria-label={completed ? `${num} 완료` : undefined}>
              {num}
              {completed && <Check aria-hidden size={14} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
