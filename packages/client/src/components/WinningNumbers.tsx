import { useGameStore, useMyPlayer } from '../store/gameStore';

export function WinningNumbers() {
  const roomState = useGameStore((s) => s.roomState);
  const myPlayer = useMyPlayer();
  if (!roomState) return null;

  const { winningNumbers } = roomState;

  return (
    <div className="bg-lottery-card rounded-lg p-2 lg:p-4 border border-lottery-panel">
      <h2 className="text-lottery-gold text-sm font-bold mb-1 lg:mb-3">
        🎰 당첨 번호
      </h2>
      <div className="flex gap-1 sm:gap-2 justify-center">
        {winningNumbers.map((num) => {
          const completed = myPlayer?.completedNumbers.includes(num);
          return (
            <div
              key={num}
              className={`
                w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-sm
                border-2 transition-all duration-500
                ${
                  completed
                    ? 'bg-lottery-gold border-lottery-gold text-lottery-dark line-through opacity-60'
                    : 'bg-lottery-dark border-lottery-gold text-lottery-gold'
                }
              `}
            >
              {num}
            </div>
          );
        })}
      </div>
    </div>
  );
}
