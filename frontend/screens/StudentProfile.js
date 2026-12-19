import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { logout } from '../navigation/navigationRef';
import { DEPARTMENTS, levelOf } from '../utils/classes';
import { initials } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useStudentRegistration from '../hooks/useStudentRegistration';
import { Button, Enter, LoadError, Loading, Press, Screen, Section, Sheet, Txt } from '../components/ui';

const load = async () => (await api.get('/students/me')).data;

const FACE = {
  checking: 'Checking...',
  registered: 'Registered. To change it, ask your teacher to reset it.',
  missing: 'Not registered yet. Tap to register.',
  unknown: 'Could not check right now.',
};

export default function StudentProfile() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { data: me, error, reload } = useLoad(load);
  const faceStatus = useStudentRegistration();
  const [leaving, setLeaving] = useState(false);

  if (error) return <Screen inTabs><LoadError message={error} onRetry={() => reload()} /></Screen>;
  if (!me) return <Screen inTabs><Loading rows={4} height={90} /></Screen>;

  const level = levelOf(me.department);
  const facts = [
    ['Course', DEPARTMENTS[me.department]?.name || me.department],
    [level.yearWord, me.year],
    ['Division', me.division],
    ['Roll number', me.rollNo],
  ];

  return (
    <Screen inTabs>
      <Enter style={{ backgroundColor: theme.hero, borderRadius: RADIUS.large, padding: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View
            style={{
              width: 64, height: 64, borderRadius: 32, backgroundColor: theme.heroFill,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Txt kind="title" color="hero">{initials(me.name)}</Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt kind="title" color="onHero">{me.name}</Txt>
            <Txt kind="small" color="onHeroMuted">{me.email}</Txt>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 20, rowGap: 14 }}>
          {facts.map(([label, value]) => (
            <View key={label} style={{ width: '50%' }}>
              <Txt kind="small" color="onHeroMuted">{label}</Txt>
              <Txt kind="heading" color="onHero">{value}</Txt>
            </View>
          ))}
        </View>
      </Enter>

      <Section title="Your subjects">
        {me.subjects.length ? (
          <View>
            {me.subjects.map((s, i) => (
              <Enter
                key={s.name}
                order={i + 1}
                style={{
                  flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 14,
                  borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                }}
              >
                <Txt kind="strong" style={{ flex: 1 }}>{s.name}</Txt>
                <Txt color="muted">{s.teacher}</Txt>
              </Enter>
            ))}
          </View>
        ) : null}
        {!me.subjectsFromAdmission && (
          <Txt kind="small" color="muted" style={{ marginTop: 6 }}>
            {me.subjects.length
              ? 'These are the subjects taught to your class. The college has not entered your own choices yet.'
              : 'The college has not entered your subjects yet.'}
          </Txt>
        )}
      </Section>

      <Section title="Face">
        <Press
          onPress={() => navigation.navigate('Face')}
          disabled={faceStatus !== 'missing'}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,
            borderRadius: RADIUS.medium, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
          }}
        >
          <Ionicons
            name={faceStatus === 'registered' ? 'checkmark-circle' : 'happy-outline'}
            size={26}
            color={faceStatus === 'registered' ? theme.present : theme.muted}
          />
          <Txt style={{ flex: 1 }}>{FACE[faceStatus]}</Txt>
          {faceStatus === 'missing' && <Ionicons name="chevron-forward" size={20} color={theme.muted} />}
        </Press>
      </Section>

      <Button title="Log out" icon="log-out-outline" kind="plain" onPress={() => setLeaving(true)} style={{ marginTop: 32 }} />
      <Sheet open={leaving} title="Log out?" text="You will need your email and password to come back." onClose={() => setLeaving(false)}>
        <Button title="Log out" kind="danger" onPress={logout} />
        <Button title="Stay" kind="plain" onPress={() => setLeaving(false)} />
      </Sheet>
    </Screen>
  );
}
