import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../config/api';
import { getSession } from '../utils/session';
import { DEPARTMENTS, levelOf, sameClass, yearLabel } from '../utils/classes';
import { clock, plural } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import ClassStamp from '../components/ClassStamp';
import LogoutButton from '../components/LogoutButton';
import { Button, Empty, Enter, LoadError, Loading, Pill, Press, Screen, Section, Txt } from '../components/ui';

const load = async () => {
  const [classes, today] = await Promise.all([api.get('/teachers/classes'), api.get('/teachers/sessions/today')]);
  return { ...classes.data, today: today.data.sessions };
};

const STATE = {
  open: { text: 'Open now', tone: 'present' },
  closed: { text: 'Not finalized', tone: 'partial' },
  final: { text: 'Final', tone: 'plain' },
};

const groupOf = (c) => `${c.department}|${c.year}`;
const unique = (list, key) => [...new Map(list.map((x) => [key(x), x])).values()];

function Tile({ selected, faded, onPress, label, children, style }) {
  const theme = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[{
        minHeight: 64, borderRadius: RADIUS.medium, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 12,
        justifyContent: 'center',
        backgroundColor: selected ? theme.primary : faded ? 'transparent' : theme.surface,
        borderColor: selected ? theme.primary : theme.border,
        borderStyle: faded && !selected ? 'dashed' : 'solid',
      }, style]}
    >
      {children}
    </Press>
  );
}

// Subject, then year, then division. Each step only offers what this teacher teaches.
function ClassPicker({ classes, picked, setPicked }) {
  const subjects = unique(classes, (c) => c.subject);
  const inSubject = classes.filter((c) => c.subject === picked.subject);
  const groups = unique(inSubject, groupOf);
  const group = groups.find((c) => groupOf(c) === picked.group);
  const inGroup = inSubject.filter((c) => groupOf(c) === picked.group);

  return (
    <>
      <Section title="1. Subject">
        <View style={{ gap: 10 }}>
          {subjects.map(({ subject }, i) => {
            const on = subject === picked.subject;
            const years = unique(classes.filter((c) => c.subject === subject), groupOf);
            return (
              <Enter key={subject} order={i}>
                <Tile selected={on} onPress={() => setPicked({ subject })}>
                  <Txt kind="heading" color={on ? 'onPrimary' : 'text'}>{subject}</Txt>
                  <Txt kind="small" color={on ? 'onPrimary' : 'muted'}>{years.map(yearLabel).join(', ')}</Txt>
                </Tile>
              </Enter>
            );
          })}
        </View>
      </Section>

      {picked.subject && (
        <Enter key={picked.subject}>
          <Section title="2. Year or standard">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {groups.map((c) => {
                const on = groupOf(c) === picked.group;
                return (
                  <Tile key={groupOf(c)} selected={on} onPress={() => setPicked({ subject: picked.subject, group: groupOf(c) })}>
                    <Txt kind="strong" color={on ? 'onPrimary' : 'text'}>{yearLabel(c)}</Txt>
                  </Tile>
                );
              })}
            </View>
          </Section>
        </Enter>
      )}

      {group && (
        <Enter key={picked.group}>
          <Section title="3. Division">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {levelOf(group.department).divisions.map((division) => {
                const mine = inGroup.some((c) => c.division === division);
                const on = division === picked.division;
                return (
                  <Tile
                    key={division}
                    selected={on}
                    faded={!mine}
                    onPress={() => setPicked({ ...picked, division })}
                    label={`Division ${division}${mine ? '' : ', not your class'}`}
                    style={{ flex: 1, height: 84, alignItems: 'center', paddingHorizontal: 4 }}
                  >
                    <Txt kind="title" color={on ? 'onPrimary' : mine ? 'text' : 'muted'}>{division}</Txt>
                  </Tile>
                );
              })}
            </View>
          </Section>
        </Enter>
      )}
    </>
  );
}

export default function TeacherHome() {
  const theme = useTheme();
  const navigation = useNavigation();
  const teacher = getSession()?.user || {};
  const { data, error, reload } = useLoad(load);
  const [picked, setPicked] = useState({});

  const [department, year] = (picked.group || '').split('|');
  const wanted = { subject: picked.subject, department, year, division: picked.division };
  const chosen = picked.division && data?.classes.find((c) => sameClass(c, wanted));

  return (
    <Screen
      inTabs
      footer={chosen && (
        <Enter key={JSON.stringify(wanted)} style={{ gap: 12 }}>
          <ClassStamp lectureClass={chosen} />
          <Button title={`Open Division ${chosen.division}`} icon="arrow-forward" onPress={() => navigation.navigate('ClassAttendance', { lectureClass: chosen })} />
        </Enter>
      )}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">{teacher.name}</Txt>
          <Txt color="muted">Which class are you in?</Txt>
        </View>
        <LogoutButton text="A lecture that is open stays open until its time ends." />
      </View>

      {data && (data.roles?.length > 0 || data.classTeacherOf.length > 0 || data.classes.length > 0) && (
        <Enter style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
          {data.classes.length > 0 && (
            <Pill
              text={`${plural(new Set(data.classes.map((c) => c.subject.toLowerCase())).size, 'subject')}, ${data.classes.length} ${data.classes.length === 1 ? 'class' : 'classes'}`}
              icon="book-outline"
              tone="plain"
            />
          )}
          {data.classTeacherOf.length > 0 && <Pill text="Class teacher" icon="ribbon-outline" tone="primary" />}
          {(data.roles || []).map((r) => (
            <Pill key={`${r.role}${r.department}`} text={`${r.name}, ${DEPARTMENTS[r.department]?.name || r.department}`} icon="star-outline" tone="primary" />
          ))}
        </Enter>
      )}

      {error ? (
        <View style={{ marginTop: 24 }}><LoadError message={error} onRetry={() => reload()} /></View>
      ) : !data ? (
        <View style={{ marginTop: 24 }}><Loading rows={4} height={72} /></View>
      ) : (
        <>
          {data.today.length > 0 && (
            <Section title="Today">
              {data.today.map((s, i) => (
                <Press
                  key={s.sessionId}
                  onPress={() => navigation.navigate('ClassAttendance', { lectureClass: s, session: s })}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
                    borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Txt kind="strong">{s.subject}</Txt>
                    <Txt kind="small" color="muted">{yearLabel(s)}, Division {s.division}, {clock(s.openedAt)}</Txt>
                  </View>
                  <Pill {...STATE[s.state]} />
                  <Ionicons name="chevron-forward" size={18} color={theme.muted} />
                </Press>
              ))}
            </Section>
          )}

          {data.classes.length === 0 ? (
            <View style={{ marginTop: 28 }}>
              <Empty
                icon="school-outline"
                title="You have no classes yet"
                text="Your HOD decides which subjects and classes you teach. They appear here as soon as they are added."
              />
            </View>
          ) : (
            <>
              <ClassPicker classes={data.classes} picked={picked} setPicked={setPicked} />
              {picked.division && !chosen && (
                <View style={{ marginTop: 20 }}>
                  <Empty
                    icon="ban-outline"
                    title={`You do not teach ${picked.subject} in Division ${picked.division}`}
                    text="Choose another division."
                  />
                </View>
              )}
            </>
          )}

          {data.classTeacherOf.length > 0 && (
            <Section title="You are class teacher of">
              {data.classTeacherOf.map((c, i) => (
                <Press
                  key={`${groupOf(c)}|${c.division}`}
                  onPress={() => navigation.navigate('ClassStudents', { studentClass: c })}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14,
                    borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
                  }}
                >
                  <Ionicons name="people-outline" size={24} color={theme.primary} />
                  <View style={{ flex: 1 }}>
                    <Txt kind="strong">{yearLabel(c)}, Division {c.division}</Txt>
                    <Txt kind="small" color="muted">Add and manage students</Txt>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.muted} />
                </Press>
              ))}
            </Section>
          )}
        </>
      )}
    </Screen>
  );
}
