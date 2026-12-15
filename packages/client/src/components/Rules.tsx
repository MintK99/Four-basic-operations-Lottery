import { BookOpen, X } from 'lucide-react';
import { useRef } from 'react';

export function Rules() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" title="계산 규칙" aria-label="계산 규칙" onClick={() => dialog.current?.showModal()}
        className="inline-flex items-center justify-center gap-1.5 min-h-10 min-w-10 text-sm text-gray-300 hover:text-white">
        <BookOpen size={18} /> 규칙
      </button>
      <dialog ref={dialog} aria-label="계산 규칙" className="game-dialog">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-lg text-lottery-gold">계산 규칙</h2>
          <button type="button" title="닫기" aria-label="닫기" className="p-2" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
        </div>
        <div className="space-y-3 text-sm leading-6 text-gray-200">
          <p>카드 4장과 주사위 3개를 한 번씩 사용합니다. 숫자가 같아도 다른 카드라면 함께 쓸 수 있습니다.</p>
          <p className="text-center font-bold text-white bg-lottery-dark py-2 rounded">^ &nbsp; → &nbsp; × ÷ &nbsp; → &nbsp; + − &nbsp; → &nbsp; ★</p>
          <p>같은 우선순위는 왼쪽부터 계산합니다. 나눗셈은 나누어떨어져야 합니다.</p>
          <p><strong className="text-lottery-gold">^ 거듭제곱</strong> &nbsp; 2 ^ 3 = 2 × 2 × 2 = 8</p>
          <p><strong className="text-lottery-gold">★ 이어붙이기</strong> &nbsp; 양쪽을 먼저 계산한 뒤 음수가 아닌 두 정수를 이어 붙입니다. 예를 들어 1 + 2 ★ 5 − 1 = 34입니다.</p>
          <p>라운드는 60초, 버저를 누르면 30초 동안 재도전할 수 있습니다. 라운드마다 카드를 3번까지 교체할 수 있습니다.</p>
        </div>
      </dialog>
    </>
  );
}
