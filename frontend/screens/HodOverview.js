import React, { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import api from '../config/api';
import { getSession } from '../utils/session';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { plural } from '../utils/format';
import { useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import LectureChart from '../components/LectureChart';
import LogoutButton from '../components/LogoutButton';
import { OwnLookSheet } from '../components/LookSheet';
import { Choices, Empty, IconButton, LoadError, Loading, Meter, Press, Screen, Section, Tabs, Txt } from '../components/ui';

const PERIODS = [{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '3 months' }];

const classOf = (l) => `${l.year} ${l.division}`;
const sum = (list, key) => list.reduce((n, l) => n + l[key], 0);
const percent = (list) => (sum(list, 'total') ? Math.round((sum(list, 'present') / sum(list, 'total')) * 100) : 0);

const group = (list, keyOf) => {
  const groups = new Map();
  for (const item of list) groups.set(keyOf(item), [...(groups.get(keyOf(item)) || []), item]);
  return groups;
};

export default function HodOverview() {
  const theme = useTheme();
  const user = getSession()?.user || {};
  const [days, setDays] = useState(30);
  const [choosingLook, setChoosingLook] = useState(false);
  const [shownClass, setShownClass] = useState('all');
  const [pickedSubject, setPickedSubject] = useState(null);

  const load = useCallback(async () => (await api.get('/admin/lectures', { params: { days } })).data.lectures, [days]);
  const { data: all, error, loading, reload } = useLoad(load);

  const classes = useMemo(() => [...group(all || [], classOf).keys()].sort(), [all]);
  const lectures = useMemo(
    () => (all || []).filter((l) => shownClass === 'all' || classOf(l) === shownClass), [all, shownClass]);
  // One row per subject of a class, weakest first, because that is what needs attention.
  const subjects = useMemo(
    () => [...group(lectures, (l) => `${l.subject}|${classOf(l)}`)]
      .map(([key, list]) => ({ key, list, percentage: percent(list), last: list[list.length - 1] }))
      .sort((a, b) => a.percentage - b.percentage),
    [lectures]);
  const current = subjects.find((s) => s.key === pickedSubject) || subjects[0];
  const title = (s) => `${yearLabel({ department: user.department, year: s.last.year })}, Division ${s.last.division}`;

  return (
    <Screen inTabs>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">{DEPARTMENTS[user.department]?.name || user.department}</Txt>
          <Txt color="muted">{user.name}, HOD</Txt>
        </View>
        <IconButton icon="color-palette-outline" label="Change your look" onPress={() => setChoosingLook(true)} />
        <LogoutButton />
      </View>
      <OwnLookSheet open={choosingLook} onClose={() => setChoosingLook(false)} />

      <Tabs options={PERIODS} value={days} onChange={setDays} />

      {error && !all ? (
        <View style={{ marginTop: 20 }}><LoadError message={error} onRetry={() => reload()} /></View>
      ) : !all ? (
        <View style={{ marginTop: 20 }}><Loading rows={4} height={90} /></View>
      ) : !all.length ? (
        <View style={{ marginTop: 20 }}>
          <Empty icon="bar-chart-outline" title="No lectures in this period" text="The graphs fill up as teachers take attendance." />
        </View>
      ) : (
        <View style={{ opacity: loading ? 0.6 : 1 }}>
          <View style={{ marginTop: 18 }}>
            <Choices
              options={[{ value: 'all', label: 'All classes' }, ...classes.map((value) => ({ value, label: value }))]}
              value={shownClass}
              onChange={setShownClass}
            />
          </View>
          {!current ? <Empty icon="bar-chart-outline" title="No lectures for this class" /> : (
            <>
              <View style={{ backgroundColor: theme.hero, borderRadius: theme.radius.large, padding: 22 }}>
                <Txt kind="display" color="onHero">{percent(lectures)}%</Txt>
                <Txt color="onHeroMuted">average attendance over {plural(lectures.length, 'lecture')}</Txt>
              </View>

              <Section title={`${current.last.subject}, each lecture`}>
                <Txt kind="small" color="muted" style={{ marginTop: -8, marginBottom: 12 }}>{title(current)}, {current.last.teacherName}</Txt>
                <LectureChart key={current.key} lectures={current.list} />
              </Section>

              <Section title="By subject, lowest first">
                <Txt kind="small" color="muted" style={{ marginTop: -8, marginBottom: 4 }}>Tap a subject to see its lectures above.</Txt>
                {subjects.map((s) => (
                  <Press
                    key={s.key}
                    onPress={() => setPickedSubject(s.key)}
                    accessibilityState={{ selected: s.key === current.key }}
                    style={{
                      paddingVertical: 12, paddingHorizontal: 12, marginHorizontal: -12, borderRadius: theme.radius.medium,
                      backgroundColor: s.key === current.key ? theme.primarySoft : 'transparent',
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                      <Txt kind="strong" style={{ flex: 1 }}>{s.last.subject}</Txt>
                      <Txt kind="strong">{s.percentage}%</Txt>
                    </View>
                    <Meter percentage={s.percentage} height={6} />
                    <Txt kind="small" color={s.key === current.key ? 'text' : 'muted'}>
                      {title(s)}, about {Math.round(sum(s.list, 'present') / s.list.length)} of {s.last.total} students
                    </Txt>
                  </Press>
                ))}
              </Section>
            </>
          )}
        </View>
      )}
    </Screen>
  );
}
