import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useGameStore } from '../store/gameStore';

export function Notifications() {
  const { notifications } = useGameStore();

  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-2 right-2 z-50 flex flex-col gap-2 w-80 max-w-[94%] lg:bottom-4 lg:right-4">
      {notifications.map((n) => (
        <NotificationItem key={n.id} {...n} />
      ))}
    </div>
  );
}

function NotificationItem({
  message,
  type,
  id,
}: {
  message: string;
  type: 'success' | 'error' | 'info';
  id: number;
}) {
  const remove = useGameStore((s) => s.removeNotification);
  useEffect(() => {
    const t = setTimeout(() => remove(id), 3000);
    return () => clearTimeout(t);
  }, [id, remove]);

  const bg =
    type === 'success'
      ? 'bg-green-700 border-green-500'
      : type === 'error'
      ? 'bg-red-800 border-red-600'
      : 'bg-blue-800 border-blue-600';

  return (
    <div
      className={`${bg} border text-white text-sm rounded-lg px-3 py-2 shadow-lg hidden last:flex lg:flex items-center gap-2`}
    >
      <span className="flex-1">{message}</span>
      <button className="pointer-events-auto p-1" aria-label="알림 닫기" title="알림 닫기" onClick={() => remove(id)}><X size={16} /></button>
    </div>
  );
}
