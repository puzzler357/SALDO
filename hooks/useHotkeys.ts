import { useEffect } from 'react';

type KeyHandler = (e: KeyboardEvent) => void;

interface HotkeyConfig {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean; // Command on Mac
  action: () => void;
  preventDefault?: boolean;
}

export const useHotkeys = (hotkeys: HotkeyConfig[]) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        // Allow navigation hotkeys even in inputs if using Alt/Ctrl modifiers
        // But preventing default typing is dangerous, so we selectively allow
        const isModifierPressed = e.ctrlKey || e.altKey || e.metaKey;
        if (!isModifierPressed) return;
      }

      for (const config of hotkeys) {
        if (
          e.key.toLowerCase() === config.key.toLowerCase() &&
          !!e.ctrlKey === !!config.ctrlKey &&
          !!e.altKey === !!config.altKey &&
          !!e.shiftKey === !!config.shiftKey &&
          !!e.metaKey === !!config.metaKey
        ) {
          if (config.preventDefault !== false) {
            e.preventDefault();
          }
          config.action();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hotkeys]);
};