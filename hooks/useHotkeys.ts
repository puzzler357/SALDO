import { useEffect } from 'react';

type KeyHandler = (e: KeyboardEvent) => void;

interface HotkeyConfig {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean; // Command on Mac
  systemKey?: boolean; // Ctrl on Windows/Linux, Cmd on macOS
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
        const matchesSystemKey = config.systemKey ? (e.ctrlKey || e.metaKey) : true;
        const matchesCtrlKey = config.systemKey ? true : !!e.ctrlKey === !!config.ctrlKey;
        const matchesMetaKey = config.systemKey ? true : !!e.metaKey === !!config.metaKey;

        if (
          e.key.toLowerCase() === config.key.toLowerCase() &&
          matchesCtrlKey &&
          !!e.altKey === !!config.altKey &&
          !!e.shiftKey === !!config.shiftKey &&
          matchesMetaKey &&
          matchesSystemKey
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