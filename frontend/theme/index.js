import React, { createContext, useContext } from 'react';
import { useLook } from './look';
import { DEFAULT_LOOK, LOOKS } from './themes';

const ThemeContext = createContext(LOOKS[DEFAULT_LOOK].student);

export const useTheme = () => useContext(ThemeContext);

const withTheme = (role) => (Screen) =>
  function ThemedScreen(props) {
    return (
      <ThemeContext.Provider value={LOOKS[useLook()][role]}>
        <Screen {...props} />
      </ThemeContext.Provider>
    );
  };

// Wrap a screen in the navigator to give it the right colours.
export const forStudent = withTheme('student');
export const forTeacher = withTheme('teacher');
export const forAdmin = withTheme('admin');

export const FONT = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
};
