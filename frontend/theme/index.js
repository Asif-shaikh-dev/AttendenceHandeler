import React, { createContext, useContext } from 'react';
import { ADMIN_THEME, STUDENT_THEME, TEACHER_THEME } from './themes';

const ThemeContext = createContext(STUDENT_THEME);

export const useTheme = () => useContext(ThemeContext);

const withTheme = (theme) => (Screen) =>
  function ThemedScreen(props) {
    return (
      <ThemeContext.Provider value={theme}>
        <Screen {...props} />
      </ThemeContext.Provider>
    );
  };

// Wrap a screen in the navigator to give it the right colours.
export const forStudent = withTheme(STUDENT_THEME);
export const forTeacher = withTheme(TEACHER_THEME);
export const forAdmin = withTheme(ADMIN_THEME);

export const FONT = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
};

export const RADIUS = { small: 10, medium: 16, large: 24 };
