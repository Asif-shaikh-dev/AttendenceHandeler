// The coloured panel at the top of the login pages. Without an icon it shows the app's logo.
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { Logo } from './Brand';
import { Enter, Txt } from './ui';

export default function BrandPanel({ icon, title, text }) {
  const theme = useTheme();
  return (
    <Enter style={{ backgroundColor: theme.hero, borderRadius: theme.radius.large, padding: 24, marginBottom: 24 }}>
      {icon ? (
        <>
          <View
            style={{
              width: 52, height: 52, borderRadius: theme.radius.medium, backgroundColor: theme.heroFill,
              alignItems: 'center', justifyContent: 'center', marginBottom: 18,
            }}
          >
            <Ionicons name={icon} size={28} color={theme.hero} />
          </View>
          <Txt kind="display" color="onHero">{title}</Txt>
        </>
      ) : (
        <View style={{ marginBottom: 16 }}><Logo height={54} color={theme.onHero} tick={theme.heroFill} /></View>
      )}
      <Txt color="onHeroMuted">{text}</Txt>
    </Enter>
  );
}
