import { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { useApp } from '../context/AppContext';

/**
 * Guards in-app navigation and tab close while `when` is true.
 * `isAllowed(nextPathname)` lets some routes through (e.g. Setup <-> Markets share one draft).
 * `onDiscard` runs when the user confirms leaving. Call `bypass()` right before navigating after a save.
 */
export default function useUnsavedChanges(when, { isAllowed, onDiscard, message } = {}) {
  const { confirm } = useApp();
  const skip = useRef(false);
  const asking = useRef(false);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!when || skip.current) return false;
    if (currentLocation.pathname === nextLocation.pathname) return false;
    return !(isAllowed && isAllowed(nextLocation.pathname));
  });

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    confirm({
      title: 'Discard unsaved changes?',
      message: message || 'You have unsaved changes on this page. Leave without saving?',
      confirmText: 'Discard & leave',
      variant: 'danger',
    }).then((ok) => {
      asking.current = false;
      if (ok) {
        onDiscard?.();
        blocker.proceed();
      } else {
        blocker.reset();
      }
    });
  }, [blocker, confirm, message, onDiscard]);

  useEffect(() => {
    if (!when) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);

  useEffect(() => {
    if (!when) skip.current = false;
  }, [when]);

  const bypass = useCallback(() => {
    skip.current = true;
  }, []);

  return { bypass };
}
