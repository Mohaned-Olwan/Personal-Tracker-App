import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * How many pixels of the screen the on-screen keyboard currently covers.
 * - Android app: edge-to-edge means the window no longer shrinks, so we pad by this.
 * - Web (iPhone Safari): the visual viewport shrinks but the page doesn't, same idea.
 * - Web (Android Chrome): index.html asks Chrome to resize the page itself, so this stays ~0.
 */
export function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const vv = typeof window !== 'undefined' ? window.visualViewport : null;
      if (!vv) return;
      const on = () => setH(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
      vv.addEventListener('resize', on);
      vv.addEventListener('scroll', on);
      return () => {
        vv.removeEventListener('resize', on);
        vv.removeEventListener('scroll', on);
      };
    }
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) =>
      setH(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}
