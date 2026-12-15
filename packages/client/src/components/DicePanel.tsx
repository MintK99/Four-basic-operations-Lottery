import { Dices } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

export function DicePanel() {
  const roomState = useGameStore((s) => s.roomState);
  if (!roomState) return null;

  return (
    <div className="dice-panel">
      <h2><Dices />연산 주사위</h2>
      <div className="dice-row">
        {(roomState.currentOperators ?? ['?', '?', '?']).map((op, i) => (
          <div key={i} className="operator" data-op={op}>{op === '-' ? '−' : op}</div>
        ))}
      </div>
    </div>
  );
}
