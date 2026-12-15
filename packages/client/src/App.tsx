import { HomePage } from './pages/HomePage';
import { GamePage } from './pages/GamePage';
import { Notifications } from './components/Notification';
import { useSocketEvents } from './hooks/useSocketEvents';
import { useGameStore } from './store/gameStore';

export default function App() {
  const playerId = useGameStore((s) => s.playerId);
  const recovering = useSocketEvents();

  return (
    <>
      <Notifications />
      {!playerId ? (
        <HomePage />
      ) : recovering ? (
        <main className="min-h-screen grid place-items-center p-4 text-white" role="status">
          대결에 다시 연결하는 중...
        </main>
      ) : (
        <GamePage />
      )}
    </>
  );
}
