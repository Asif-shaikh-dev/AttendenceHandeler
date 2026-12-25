// Where the super admin chooses how the app looks for everyone, and an HOD how their own pages look.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { useTheme } from '../theme';
import { chooseOwnLook, useLook, useOwnLook } from '../theme/look';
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

// Student, teacher and HOD side by side, or only the HOD's page.
export const LookPreview = ({ name, size, onlyHod }) => {
  const { student, teacher, admin } = LOOKS[name];
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {(onlyHod ? [admin] : [student, teacher, admin]).map((theme, i) => <MiniPage key={i} theme={theme} size={size} />)}
    </View>
  );
};

function LookRow({ name, title, text, on, onPress, onlyHod }) {
  const theme = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={`${title}. ${text}`}
      accessibilityState={{ selected: on }}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 7, paddingHorizontal: 12, borderRadius: theme.radius.medium,
        borderWidth: 2, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primarySoft : theme.surface,
      }}
    >
      <LookPreview name={name} size={0.8} onlyHod={onlyHod} />
      <View style={{ flex: 1 }}>
        <Txt kind="strong" color={on ? 'onPrimarySoft' : 'text'}>{title}</Txt>
        <Txt kind="small" color={on ? 'onPrimarySoft' : 'muted'}>{text}</Txt>
      </View>
      {on && <Ionicons name="checkmark-circle" size={24} color={theme.primary} />}
    </Press>
  );
}

export default function LookSheet({ open, onClose }) {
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
      text="Changes the app for all students, teachers and HODs. HODs who chose their own look keep it."
      onClose={onClose}
      footer={(
        <>
          <Button title="Use for everyone" icon="color-palette-outline" onPress={apply} loading={saving} disabled={picked === current} />
          <Button title="Cancel" kind="plain" onPress={onClose} />
        </>
      )}
    >
      {Object.entries(LOOKS).map(([name, look]) => (
        <LookRow
          key={name} name={name} title={look.name} text={name === current ? 'In use now' : look.text}
          on={name === picked} onPress={() => setPicked(name)}
        />
      ))}
    </Sheet>
  );
}

// Changes at once, so the HOD sees each look on the real page behind the list.
export function OwnLookSheet({ open, onClose }) {
  const college = useLook();
  const own = useOwnLook();
  return (
    <Sheet
      open={open}
      title="Your look"
      text="Changes only the HOD pages on this phone."
      onClose={onClose}
      footer={<Button title="Done" onPress={onClose} />}
    >
      <LookRow
        name={college} title="Same as the college" text={`Now ${LOOKS[college].name}`} onlyHod
        on={!own} onPress={() => chooseOwnLook('')}
      />
      {Object.entries(LOOKS).map(([name, look]) => (
        <LookRow
          key={name} name={name} title={look.name} text={look.text} onlyHod
          on={name === own} onPress={() => chooseOwnLook(name)}
        />
      ))}
    </Sheet>
  );
}
