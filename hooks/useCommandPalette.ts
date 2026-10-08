import { useCallback, useEffect } from 'react';

type CommandPaletteCallback = () => void;

/**
 * Hook for opening/closing the CommandPalette programmatically.
 * Components that need to trigger the CommandPalette should call `useCommandPalette().open()`.
 */
export function useCommandPalette() {
  const open = useCallback(() => {
    window.dispatchEvent(new CustomEvent('saldo:open-command-palette'));
  }, []);

  const close = useCallback(() => {
    window.dispatchEvent(new CustomEvent('saldo:close-command-palette'));
  }, []);

  const toggle = useCallback(() => {
    window.dispatchEvent(new CustomEvent('saldo:toggle-command-palette'));
  }, []);

  return { open, close, toggle };
}

/**
 * Subscribe to CommandPalette open events — useful for layout components
 * that need to react to the palette presence (e.g. backdrop, layout shift).
 */
export function useCommandPaletteOpen(callback: (open: boolean) => void) {
  useEffect(() => {
    const handleOpen = () => callback(true);
    const handleClose = () => callback(false);

    window.addEventListener('saldo:open-command-palette', handleOpen);
    window.addEventListener('saldo:close-command-palette', handleClose);

    return () => {
      window.removeEventListener('saldo:open-command-palette', handleOpen);
      window.removeEventListener('saldo:close-command-palette', handleClose);
    };
  }, [callback]);
}
