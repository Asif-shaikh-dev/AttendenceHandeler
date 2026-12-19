import { useState } from 'react';
import Toast from 'react-native-toast-message';
import { errorMessage } from '../config/api';

// Sends a change to the server and shows the answer. Resolves to true if it worked.
export default function useSave() {
  const [saving, setSaving] = useState(false);
  const save = async (request) => {
    setSaving(true);
    try {
      const { data } = await request();
      // After the sheet that asked has closed, or the message would close with it.
      setTimeout(() => Toast.show({ type: 'success', text1: data.message }), 350);
      return true;
    } catch (error) {
      Toast.show({ type: 'error', text1: errorMessage(error) });
      return false;
    } finally {
      setSaving(false);
    }
  };
  return [save, saving];
}
