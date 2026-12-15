import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';

export function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const label = dark ? '라이트 모드' : '다크 모드';

  function toggle() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    setDark(!dark);
    try {
      localStorage.setItem('lottery-theme', next);
    } catch {
      // Storage may be unavailable in a private window.
    }
  }

  return (
    <button type="button" className="tool-button" onClick={toggle} title={label} aria-label={label}>
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
