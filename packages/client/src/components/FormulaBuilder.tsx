import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Card, Operator, FormulaSubmission } from '@lottery/shared';
import { useGameStore, useMyPlayer } from '../store/gameStore';
import socket from '../socket';

const OPERATOR_DISPLAY: Record<Operator, string> = {
  '+': '+', '-': '−', '×': '×', '÷': '÷', '^': '^', '★': '★',
};

const OPERATOR_COLORS: Record<Operator, string> = {
  '+': 'text-green-400 border-green-600',
  '-': 'text-red-400 border-red-600',
  '×': 'text-blue-400 border-blue-600',
  '÷': 'text-yellow-400 border-yellow-600',
  '^': 'text-purple-400 border-purple-600',
  '★': 'text-orange-400 border-orange-600',
};

export function FormulaBuilder() {
  const { roomState, playerId, addNotification } = useGameStore();
  const myPlayer = useMyPlayer();
  if (!roomState || !myPlayer) return null;

  const { phase, buzzedPlayerId, buzzTimerEnd, currentOperators } = roomState;
  if (phase !== 'BUZZED' || buzzedPlayerId !== playerId || currentOperators?.length !== 3) return null;

  return (
    <FormulaInput
      key={buzzTimerEnd}
      cards={myPlayer.cards}
      currentOperators={currentOperators}
      onError={(message) => addNotification(message, 'error')}
    />
  );
}

function FormulaInput({ cards, currentOperators, onError }: {
  cards: Card[];
  currentOperators: Operator[];
  onError: (message: string) => void;
}) {
  const [cardIds, setCardIds] = useState<(string | null)[]>([null, null, null, null]);
  // 주사위 인덱스(0·1·2)를 저장 — 어떤 주사위가 어느 슬롯에 들어갔는지 추적
  const [opSlots, setOpSlots] = useState<(number | null)[]>([null, null, null]);

  const [submitting, setSubmitting] = useState(false);
  const cardSlots = cardIds.map((id) => cards.find((card) => card.id === id) ?? null);

  // 이미 사용된 카드 id
  const usedCardIds = new Set(cardSlots.filter(Boolean).map((c) => c!.id));
  // 이미 사용된 주사위 인덱스
  const usedDiceIndices = new Set(opSlots.filter((v) => v !== null) as number[]);

  function placeCard(card: Card, slotIndex: number) {
    setCardIds((prev) => {
      const next = [...prev];
      next[slotIndex] = card.id;
      return next;
    });
  }

  function removeCard(slotIndex: number) {
    setCardIds((prev) => {
      const next = [...prev];
      next[slotIndex] = null;
      return next;
    });
  }

  function placeOperator(diceIndex: number, formulaSlot: number) {
    setOpSlots((prev) => {
      const next = [...prev];
      next[formulaSlot] = diceIndex;
      return next;
    });
  }

  function removeOperator(formulaSlot: number) {
    setOpSlots((prev) => {
      const next = [...prev];
      next[formulaSlot] = null;
      return next;
    });
  }

  function resetSlots() {
    setCardIds([null, null, null, null]);
    setOpSlots([null, null, null]);
  }

  // opSlots의 주사위 인덱스를 실제 연산자 값으로 변환
  const resolvedOps = opSlots.map((idx) => (idx !== null ? currentOperators[idx] : null));

  const allCardsFilled = cardSlots.every(Boolean);
  const allOpsFilled = resolvedOps.every(Boolean);
  const canSubmit = allCardsFilled && allOpsFilled;

  const previewFormula = canSubmit
    ? cardSlots
        .map((card, index) => {
          const op = resolvedOps[index];
          return `${card!.value}${op ? OPERATOR_DISPLAY[op] : ''}`;
        })
        .join('')
    : '';

  function handleSubmit() {
    if (!canSubmit || submitting) return;
    const ids = cardSlots.map((c) => c!.id) as [string, string, string, string];
    const ops = resolvedOps as [Operator, Operator, Operator];
    const submission: FormulaSubmission = { cardIds: ids, operators: ops };
    setSubmitting(true);
    socket.timeout(5_000).emit('game:submit', submission, (err, res) => {
      setSubmitting(false);
      if (err || !res.ok) {
        onError(res?.message ?? '제출 응답을 받지 못했습니다.');
        return;
      }
      resetSlots();
    });
  }

  return (
    <div className="w-full bg-lottery-card rounded-lg p-2 lg:p-4 border-2 border-lottery-gold">
      <h2 className="text-lottery-gold text-sm font-bold mb-2">
        수식 만들기
      </h2>

      {/* 수식 슬롯 */}
      <div className={`flex items-center gap-1 justify-center mb-2 ${submitting ? 'pointer-events-none' : ''}`}>
        {[0, 1, 2, 3].map((i) => (
          <div key={`slot-${i}`} className="contents">
            <CardSlot card={cardSlots[i]} onRemove={() => removeCard(i)} />
            {i < 3 && (
              <OperatorSlot
                op={resolvedOps[i] ?? null}
                onRemove={() => removeOperator(i)}
              />
            )}
          </div>
        ))}
      </div>

      {/* 카드 패 */}
      <div className="mb-2">
        <p className="text-xs text-gray-300 mb-1">카드 선택 (4장)</p>
        <div className="grid grid-cols-8 gap-1">
          {cards.map((card) => {
            const used = usedCardIds.has(card.id);
            const emptySlot = cardSlots.findIndex((s) => s === null);
            return (
              <button
                key={card.id}
                disabled={submitting || used || emptySlot === -1}
                onClick={() => !used && emptySlot !== -1 && placeCard(card, emptySlot)}
                className={`
                  min-w-0 h-11 rounded-lg border-2 font-bold text-lg transition-colors
                  ${
                    used
                      ? 'bg-gray-800 border-gray-700 text-gray-600 cursor-not-allowed'
                      : 'bg-lottery-panel border-lottery-gold text-white hover:bg-lottery-gold hover:text-lottery-dark cursor-pointer active:scale-95'
                  }
                `}
              >
                {card.value}
              </button>
            );
          })}
        </div>
      </div>

      {/* 연산자 선택 */}
      <div className="mb-2">
        <p className="text-xs text-gray-300 mb-1">연산자 배치</p>
        <div className="grid grid-cols-3 gap-2">
          {currentOperators.map((op, diceIdx) => {
            // 이 주사위가 이미 어느 수식 슬롯에 배치됐는지 확인
            const placed = usedDiceIndices.has(diceIdx);
            const emptyOpSlot = opSlots.findIndex((s) => s === null);
            return (
              <button
                key={diceIdx}
                disabled={submitting || placed || emptyOpSlot === -1}
                onClick={() => !placed && emptyOpSlot !== -1 && placeOperator(diceIdx, emptyOpSlot)}
                className={`
                  h-10 rounded-lg border-2 font-bold text-lg transition-colors
                  ${OPERATOR_COLORS[op]}
                  ${
                    placed
                      ? 'opacity-30 cursor-not-allowed bg-gray-900'
                      : 'bg-lottery-dark hover:bg-lottery-panel cursor-pointer active:scale-95'
                  }
                `}
              >
                {OPERATOR_DISPLAY[op]}
              </button>
            );
          })}
        </div>
      </div>

      {/* 미리보기 */}
      <div className="h-6 text-center">
        <span className="text-gray-300 font-mono text-sm">{previewFormula}</span>
      </div>

      {/* 버튼 */}
      <div className="flex gap-2">
        <button
          onClick={resetSlots}
          disabled={submitting}
          className="w-12 h-11 grid place-items-center rounded-lg bg-gray-700 text-gray-300"
          title="초기화" aria-label="초기화"
        >
          <RotateCcw size={18} />
        </button>
        <button
          onClick={handleSubmit}
          disabled={!canSubmit || submitting}
          className={`
            flex-grow py-2 rounded-lg font-bold text-sm transition-all
            ${
              canSubmit
                ? 'bg-lottery-gold text-lottery-dark hover:brightness-110 active:scale-95 shadow-md'
                : 'bg-gray-700 text-gray-500 cursor-not-allowed'
            }
          `}
        >
          제출
        </button>
      </div>
    </div>
  );
}

function CardSlot({ card, onRemove }: { card: Card | null; onRemove: () => void }) {
  return (
    <button type="button" disabled={!card} aria-label={card ? `${card.value} 카드 빼기` : '빈 카드 칸'}
      onClick={card ? onRemove : undefined}
      className={`
        w-10 min-w-0 h-11 rounded-lg border-2 font-bold text-lg flex items-center justify-center
        transition-all
        ${
          card
            ? 'bg-lottery-panel border-lottery-gold text-white cursor-pointer hover:border-red-400'
            : 'bg-lottery-dark border-dashed border-gray-600 text-gray-600'
        }
      `}
    >
      {card ? card.value : '?'}
    </button>
  );
}

function OperatorSlot({ op, onRemove }: { op: Operator | null; onRemove: () => void }) {
  return (
    <button type="button" disabled={!op} aria-label={op ? `${op} 연산자 빼기` : '빈 연산자 칸'}
      onClick={op ? onRemove : undefined}
      className={`
        w-8 h-8 rounded font-bold flex items-center justify-center text-sm border
        transition-all
        ${
          op
            ? `bg-lottery-dark cursor-pointer ${OPERATOR_COLORS[op]}`
            : 'border-dashed border-gray-700 text-gray-700'
        }
      `}
    >
      {op ? OPERATOR_DISPLAY[op] : '·'}
    </button>
  );
}
