import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { useGameStore } from '../store/gameStore';

export function Notifications() {
  const { notifications } = useGameStore();

  return (
    <div aria-live="polite" className="notices">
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

  const Icon = type === 'success' ? CheckCircle2 : type === 'error' ? CircleAlert : Info;
  return (
    <div className={`notice ${type}`}>
      <Icon size={19} aria-hidden />
      <span className="flex-1">{message}</span>
      <button className="pointer-events-auto p-1" aria-label="알림 닫기" title="알림 닫기" onClick={() => remove(id)}><X size={16} /></button>
    </div>
  );
}
