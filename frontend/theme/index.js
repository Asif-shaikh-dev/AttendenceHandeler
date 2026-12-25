import React, { createContext, useContext } from 'react';
import { useLook, useOwnLook } from './look';
import { DEFAULT_LOOK, LOOKS } from './themes';

const ThemeContext = createContext(LOOKS[DEFAULT_LOOK].student);

export const useTheme = () => useContext(ThemeContext);

const useHodLook = () => {
  const college = useLook();
  return useOwnLook() || college;
};

const withTheme = (role, useName = useLook) => (Screen) =>
  function ThemedScreen(props) {
    return (
      <ThemeContext.Provider value={LOOKS[useName()][role]}>
        <Screen {...props} />
      </ThemeContext.Provider>
    );
  };

// Wrap a screen in the navigator to give it the right colours.
export const forStudent = withTheme('student');
export const forTeacher = withTheme('teacher');
export const forAdmin = withTheme('admin');
export const forHod = withTheme('admin', useHodLook); // an HOD can choose their own look

export const FONT = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
};
