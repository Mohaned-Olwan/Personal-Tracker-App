import { createContext, useContext } from 'react';

/** Height of the translucent header that floats over the screen (0 when the header isn't overlaid). */
export const HeaderInsetCtx = createContext(0);
export const useHeaderInset = () => useContext(HeaderInsetCtx);
