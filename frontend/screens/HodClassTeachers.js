import React, { useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { levelOf, yearLabel } from '../utils/classes';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import useSave from '../hooks/useSave';
import { Button, Card, LoadError, Loading, Press, Screen, Section, Sheet, Txt } from '../components/ui';

const load = async () => (await api.get('/admin/teachers')).data;

export default function HodClassTeachers() {
  const theme = useTheme();
  const { data, error, reload } = useLoad(load);
  const [save, saving] = useSave();
  const [chosen, setChosen] = useState(null); // { year, division }

  const teacherOf = (c) => data.classTeachers.find((x) => x.year === c?.year && x.division === c?.division);
  const choose = async (teacherId) => {
    await save(() => api.post('/admin/class-teacher', { ...chosen, teacherId }));
    setChosen(null);
    reload(true);
  };
  const level = data && levelOf(data.department);
  const current = data && teacherOf(chosen);
  // Teachers of this class first, then the rest of the department.
  const teaches = (t) => t.classes.some((c) => c.year === chosen?.year && c.division === chosen?.division);
  const candidates = (data?.teachers || [])
    .filter((t) => t.own || t.classes.length)
    .sort((a, b) => teaches(b) - teaches(a));

  return (
    <Screen inTabs>
      <Txt kind="title">Class teachers</Txt>
      <Txt color="muted">The class teacher adds and manages the students of that division.</Txt>

      {error && !data ? (
        <View style={{ marginTop: 20 }}><LoadError message={error} onRetry={() => reload()} /></View>
      ) : !data ? (
        <View style={{ marginTop: 20 }}><Loading rows={5} /></View>
      ) : level.years.map((year) => (
        <Section key={year} title={yearLabel({ department: data.department, year })}>
          <Card>{level.divisions.map((division, i) => {
            const teacher = teacherOf({ year, division });
            return (
              <Press
                key={division}
                onPress={() => setChosen({ year, division })}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56,
                  borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                }}
              >
                <Txt kind="heading" style={{ width: 28 }}>{division}</Txt>
                <Txt style={{ flex: 1 }} color={teacher ? 'text' : 'muted'}>{teacher ? teacher.name : 'Not chosen yet'}</Txt>
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Press>
            );
          })}</Card>
        </Section>
      ))}

      <Sheet
        open={Boolean(chosen)}
        title="Choose the class teacher"
        text={chosen ? `${yearLabel({ department: data.department, year: chosen.year })}, Division ${chosen.division}` : ''}
        onClose={() => setChosen(null)}
      >
        {!candidates.length && <Txt color="muted">Add teachers to your department first.</Txt>}
        {candidates.map((t) => (
          <Press
            key={t.id}
            disabled={saving}
            onPress={() => choose(t.id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}
          >
            <View style={{ flex: 1 }}>
              <Txt kind="strong">{t.name}</Txt>
              {teaches(t) && <Txt kind="small" color="muted">Teaches this class</Txt>}
            </View>
            {current?.teacherId === t.id && <Ionicons name="checkmark-circle" size={22} color={theme.primary} />}
          </Press>
        ))}
        {current && <Button title="No class teacher" kind="danger" onPress={() => choose(null)} loading={saving} />}
        <Button title="Cancel" kind="plain" onPress={() => setChosen(null)} />
      </Sheet>
    </Screen>
  );
}
