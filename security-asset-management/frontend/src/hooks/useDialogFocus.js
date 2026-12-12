import { useEffect, useRef } from 'react';

export default function useDialogFocus(open, busy, close) {
  const state = useRef({ busy, close });
  state.current = { busy, close };
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const dialog = document.querySelector('[role="dialog"]');
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const selector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';
    const focusable = () => Array.from(dialog?.querySelectorAll(selector) || []).filter((node) => node.getClientRects().length);
    focusable().find((node) => node.matches('[autofocus], input'))?.focus();
    function onKey(event) {
      if (event.key === 'Escape' && !state.current.busy) { event.preventDefault(); state.current.close(); }
      if (event.key !== 'Tab') return;
      const nodes = focusable();
      if (!nodes.length) { event.preventDefault(); return; }
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = oldOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
}
