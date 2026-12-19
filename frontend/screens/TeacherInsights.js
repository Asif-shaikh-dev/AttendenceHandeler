// The teacher's overview for this academic year: lectures taken, attendance in each class,
// students below 75%, and the roles the HOD has given them.
import React, { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { getSession } from '../utils/session';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { ROLES } from '../utils/roles';
import { plural, shortDay } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import { Choices, Empty, Enter, Field, LoadError, Loading, Meter, Pill, Press, Screen, Section, Txt } from '../components/ui';

const load = async () => (await api.get('/teachers/dashboard')).data;
const classLabel = (c) => `${yearLabel(c)} ${c.division}`;

function Stat({ icon, value, label, order }) {
  const theme = useTheme();
  return (
    <Enter order={order} style={{ width: '48%', flexGrow: 1 }}>
      <View style={{ backgroundColor: theme.surface, borderRadius: RADIUS.medium, padding: 14, borderWidth: 1, borderColor: theme.border, minHeight: 96 }}>
        <Ionicons name={icon} size={20} color={theme.primary} />
        <Txt kind="title" style={{ marginTop: 4 }}>{value}</Txt>
        <Txt kind="small" color="muted">{label}</Txt>
      </View>
    </Enter>
  );
}

export default function TeacherInsights() {
  const theme = useTheme();
  const navigation = useNavigation();
  const teacher = getSession()?.user || {};
  const { data, error, reload } = useLoad(load);
  const [pulled, setPulled] = useState(false);
  const [subject, setSubject] = useState('all');
  const [filter, setFilter] = useState('');

  const refresh = async () => {
    setPulled(true);
    await reload(true);
    setPulled(false);
  };

  const subjects = useMemo(() => [...new Set((data?.classes || []).map((c) => c.subject))], [data]);
  const defaulters = useMemo(() => (data?.classes || [])
    .filter((c) => subject === 'all' || c.subject === subject)
    .flatMap((c) => c.defaulters.map((d) => ({ ...d, lectureClass: c })))
    .filter((d) => !filter.trim() || d.name.toLowerCase().includes(filter.trim().toLowerCase()) || String(d.rollNo) === filter.trim())
    .sort((a, b) => Number(a.percentage) - Number(b.percentage)), [data, subject, filter]);

  const openStudent = (d) => navigation.navigate('TeacherStudent', {
    student: { department: d.lectureClass.department, year: d.lectureClass.year, division: d.lectureClass.division, rollNo: d.rollNo, name: d.name },
  });

  return (
    <Screen
      inTabs
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={theme.primary} colors={[theme.primary]} />}
    >
      <Txt kind="title">Overview</Txt>
      <Txt color="muted" style={{ marginBottom: 18 }}>{data ? `${teacher.name}, academic year ${data.academicYear}` : ' '}</Txt>

      {error && !data ? (
        <LoadError message={error} onRetry={() => reload()} />
      ) : !data ? (
        <Loading rows={4} height={96} />
      ) : (
        <>
          <Enter style={{ backgroundColor: theme.hero, borderRadius: RADIUS.large, padding: 20 }}>
            <Txt kind="small" color="onHeroMuted">Your roles</Txt>
            {data.roles.length || data.classTeacherOf.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {data.classTeacherOf.map((c) => (
                  <View key={`${c.department}${c.year}${c.division}`} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: theme.heroTrack }}>
                    <Txt kind="small" color="onHero">Class teacher, {yearLabel(c)} {c.division}</Txt>
                  </View>
                ))}
                {data.roles.map((r) => (
                  <View key={`${r.role}${r.department}`} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: theme.heroFill }}>
                    <Txt kind="small" color="hero">{r.name}, {DEPARTMENTS[r.department]?.name || r.department}</Txt>
                  </View>
                ))}
              </View>
            ) : (
              <Txt color="onHero" style={{ marginTop: 4 }}>Subject teacher. Your HOD can give you more roles.</Txt>
            )}
            {data.roles.some((r) => ROLES[r.role]?.search) && (
              <Txt kind="small" color="onHeroMuted" style={{ marginTop: 10 }}>
                Your role lets you find any student of the department in Search.
              </Txt>
            )}
          </Enter>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            <Stat order={1} icon="today-outline" value={data.totals.today} label={`${data.totals.today === 1 ? 'lecture' : 'lectures'} today`} />
            <Stat order={2} icon="calendar-outline" value={data.totals.thisWeek} label="in the last 7 days" />
            <Stat order={3} icon="albums-outline" value={data.totals.lectures} label={`this year, ${plural(data.totals.subjects, 'subject')}`} />
            <Stat
              order={4}
              icon="people-outline"
              value={data.totals.average === null ? '--' : `${data.totals.average}%`}
              label="average attendance"
            />
          </View>

          <Section title="Your classes">
            {!data.classes.length ? (
              <Empty icon="school-outline" title="No classes yet" text="Your HOD decides which subjects and classes you teach." />
            ) : data.classes.map((c, i) => (
              <Enter key={`${c.subject}|${classLabel(c)}`} order={i}>
                <Press
                  onPress={() => navigation.navigate('ClassHistory', { lectureClass: c })}
                  style={{
                    padding: 14, marginBottom: 10, borderRadius: RADIUS.medium,
                    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, gap: 4,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Txt kind="strong">{c.subject}</Txt>
                      <Txt kind="small" color="muted">{yearLabel(c)}, Division {c.division}</Txt>
                    </View>
                    <Txt kind="heading" color={c.average !== null && c.average < 75 ? 'absent' : 'text'}>
                      {c.average === null ? '--' : `${c.average}%`}
                    </Txt>
                  </View>
                  {c.average !== null && <Meter percentage={c.average} color={c.average < 75 ? theme.absent : theme.primary} height={6} />}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <Txt kind="small" color="muted" style={{ flex: 1 }}>
                      {plural(c.lectures, 'lecture')}, {plural(c.studentCount, 'student')}
                      {c.lastLecture ? `, last ${shortDay(c.lastLecture)}` : ''}
                    </Txt>
                    {c.defaulters.length > 0 && <Pill text={`${c.defaulters.length} below 75%`} tone="absent" />}
                  </View>
                </Press>
              </Enter>
            ))}
          </Section>

          <Section title={`Below 75% (${data.totals.defaulters})`}>
            {data.totals.defaulters === 0 ? (
              <Empty icon="happy-outline" title="Nobody is below 75%" text="Students who fall behind in your subjects show up here." />
            ) : (
              <>
                {subjects.length > 1 && (
                  <Choices
                    options={[{ value: 'all', label: 'All subjects' }, ...subjects.map((s) => ({ value: s, label: s }))]}
                    value={subject}
                    onChange={setSubject}
                  />
                )}
                <Field label="Filter by name or roll number" value={filter} onChangeText={setFilter} />
                {!defaulters.length && <Txt color="muted">Nobody matches.</Txt>}
                {defaulters.map((d, i) => (
                  <Press
                    key={`${classLabel(d.lectureClass)}|${d.lectureClass.subject}|${d.rollNo}`}
                    onPress={() => openStudent(d)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
                      borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                    }}
                  >
                    <Txt kind="strong" color="muted" style={{ width: 36 }}>{d.rollNo}</Txt>
                    <View style={{ flex: 1 }}>
                      <Txt kind="strong" numberOfLines={1}>{d.name}</Txt>
                      <Txt kind="small" color="muted">
                        {d.lectureClass.subject}, {classLabel(d.lectureClass)}, {d.attendedClasses} of {d.totalClasses}
                      </Txt>
                    </View>
                    <Txt kind="strong" color="absent">{d.percentage}%</Txt>
                    <Ionicons name="chevron-forward" size={18} color={theme.muted} />
                  </Press>
                ))}
              </>
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}
