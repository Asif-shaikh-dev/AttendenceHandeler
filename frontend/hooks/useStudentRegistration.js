import { useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { checkRegistration } from '../services/faceService';

// "checking" | "registered" | "missing" | "unknown" (the server could not tell us)
export default function useStudentRegistration() {
  const [faceStatus, setFaceStatus] = useState('checking');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      checkRegistration()
        .then((registered) => active && setFaceStatus(registered ? 'registered' : 'missing'))
        .catch(() => active && setFaceStatus('unknown'));
      return () => { active = false; };
    }, [])
  );

  return faceStatus;
}
