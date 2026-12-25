// Where the super admin chooses how the app looks for everyone.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { useTheme } from '../theme';
import { useLook } from '../theme/look';
import { LOOKS } from '../theme/themes';
import useSave from '../hooks/useSave';
import { Button, Press, Sheet, Txt } from './ui';

// A small drawing of a page in the colours and corners of `theme`.
function MiniPage({ theme, size = 1 }) {
  const round = (n) => Math.min(n, 24) * 0.35 * size;
  return (
    <View
      style={{
        width: 42 * size, height: 60 * size, padding: 5 * size, gap: 4 * size, overflow: 'hidden',
        borderRadius: 6 * size, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg,
      }}
    >
      <View style={{ height: 17 * size, borderRadius: round(theme.radius.large), backgroundColor: theme.hero }} />
      <View style={{ flex: 1, borderRadius: round(theme.radius.medium), backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }} />
      <View style={{ height: 9 * size, borderRadius: round(theme.radius.medium), backgroundColor: theme.primary }} />
    </View>
  );
}

// Student, teacher and HOD side by side.
export const LookPreview = ({ name, size }) => {
  const { student, teacher, admin } = LOOKS[name];
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[student, teacher, admin].map((theme, i) => <MiniPage key={i} theme={theme} size={size} />)}
    </View>
  );
};

export default function LookSheet({ open, onClose }) {
  const theme = useTheme();
  const current = useLook();
  const [picked, setPicked] = useState(current);
  const [save, saving] = useSave();
  useEffect(() => { if (open) setPicked(current); }, [open, current]);

  // The server's answer names the new look, and that changes the app.
  const apply = async () => {
    if (await save(() => api.post('/admin/look', { look: picked }))) onClose();
  };

  return (
    <Sheet
      open={open}
      title="Look of the app"
      text="Changes the app for all students, teachers and HODs."
      onClose={onClose}
    >
      {Object.entries(LOOKS).map(([name, look]) => {
        const on = name === picked;
        return (
          <Press
            key={name}
            onPress={() => setPicked(name)}
            accessibilityLabel={`${look.name}. ${look.text}`}
            accessibilityState={{ selected: on }}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 7, paddingHorizontal: 12, borderRadius: theme.radius.medium,
              borderWidth: 2, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primarySoft : theme.surface,
            }}
          >
            <LookPreview name={name} size={0.8} />
            <View style={{ flex: 1 }}>
              <Txt kind="strong" color={on ? 'onPrimarySoft' : 'text'}>{look.name}</Txt>
              <Txt kind="small" color={on ? 'onPrimarySoft' : 'muted'}>{name === current ? 'In use now' : look.text}</Txt>
            </View>
            {on && <Ionicons name="checkmark-circle" size={24} color={theme.primary} />}
          </Press>
        );
      })}
      <Button title="Use for everyone" icon="color-palette-outline" onPress={apply} loading={saving} disabled={picked === current} style={{ marginTop: 6 }} />
      <Button title="Cancel" kind="plain" onPress={onClose} />
    </Sheet>
  );
}
