// The class a teacher is working on, in large type. It is the same on every teacher page,
// so a wrong division is noticed before attendance is taken.
import React from 'react';
import { View } from 'react-native';
import { yearLabel } from '../utils/classes';
import { useTheme } from '../theme';
import { Txt } from './ui';

export default function ClassStamp({ lectureClass }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${lectureClass.subject}, ${yearLabel(lectureClass)}, Division ${lectureClass.division}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: theme.hero, borderRadius: theme.radius.large, padding: 16 }}
    >
      <View
        style={{
          width: 76, height: 84, borderRadius: theme.radius.medium, backgroundColor: theme.heroFill,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Txt kind="small" color="hero">Div</Txt>
        <Txt kind="display" color="hero">{lectureClass.division}</Txt>
      </View>
      <View style={{ flex: 1 }}>
        <Txt kind="title" color="onHero" numberOfLines={2}>{lectureClass.subject}</Txt>
        <Txt color="onHeroMuted">{yearLabel(lectureClass)}</Txt>
      </View>
    </View>
  );
}
