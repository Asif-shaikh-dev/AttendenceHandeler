// Parts of the attendance report. The student sees their own; a teacher sees the same for any of their students.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { clock, monthTitle, plural, shortDay } from '../utils/format';
import { useTheme } from '../theme';
import { Choices, Empty, Enter, Meter, Pill, Press, Txt } from './ui';

// Four numbers that say the most.
export function ReportTiles({ report }) {
  const theme = useTheme();
  const tiles = [
    { icon: 'close-circle-outline', tone: 'absent', value: report.absentCount, label: `${report.absentCount === 1 ? 'lecture' : 'lectures'} missed` },
    { icon: 'calendar-clear-outline', tone: 'partial', value: report.days.fullyAbsent.length, label: 'whole days missed' },
    { icon: 'flame-outline', tone: 'present', value: report.streaks.current, label: `present in a row, best ${report.streaks.best}` },
    {
      icon: 'time-outline', tone: 'primary',
      value: report.lastAbsent ? shortDay(report.lastAbsent.date) : 'Never',
      label: report.lastAbsent ? `last absent, ${report.lastAbsent.subject}` : 'absent this year',
    },
  ];
  const soft = { absent: theme.absentSoft, partial: theme.partialSoft, present: theme.presentSoft, primary: theme.primarySoft };
  const strong = { absent: theme.absent, partial: theme.partial, present: theme.present, primary: theme.primary };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {tiles.map((t, i) => (
        <Enter key={t.icon} order={i} style={{ width: '48%', flexGrow: 1 }}>
          <View style={{ backgroundColor: soft[t.tone], borderRadius: theme.radius.medium, padding: 14, minHeight: 104 }}>
            <Ionicons name={t.icon} size={22} color={strong[t.tone]} />
            <Txt kind="heading" style={{ marginTop: 6 }} numberOfLines={1}>{t.value}</Txt>
            <Txt kind="small" color="muted" numberOfLines={2}>{t.label}</Txt>
          </View>
        </Enter>
      ))}
    </View>
  );
}

function Bar({ percentage, order, height }) {
  const theme = useTheme();
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.value = withDelay(order * 60, withTiming(Math.min(100, Number(percentage) || 0), { duration: 650 }));
  }, [percentage, order, grow]);
  const style = useAnimatedStyle(() => ({ height: (grow.value / 100) * height }));
  const low = Number(percentage) < 75;
  return (
    <Animated.View
      style={[{ width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: low ? theme.absent : theme.primary }, style]}
    />
  );
}

// One bar per month, with the 75% line.
export function MonthBars({ months }) {
  const theme = useTheme();
  const HEIGHT = 120;
  if (!months.length) return <Txt color="muted">No lectures yet.</Txt>;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: HEIGHT }}>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, right: 0, bottom: HEIGHT * 0.75, borderTopWidth: 1, borderStyle: 'dashed', borderColor: theme.muted }}
        />
        {months.map((m, i) => (
          <View
            key={m.month}
            accessible
            accessibilityLabel={`${monthTitle(m.month)}: ${m.percentage}%, ${m.attendedClasses} of ${m.totalClasses} lectures`}
            style={{ flex: 1, height: HEIGHT, justifyContent: 'flex-end' }}
          >
            <Bar percentage={m.percentage} order={i} height={HEIGHT} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {months.map((m) => (
          <View key={m.month} style={{ flex: 1, alignItems: 'center' }}>
            <Txt kind="small" style={{ fontSize: 12 }}>{Math.round(Number(m.percentage))}%</Txt>
            <Txt kind="small" color="muted" style={{ fontSize: 11 }}>{monthTitle(m.month).slice(0, 3)}</Txt>
          </View>
        ))}
      </View>
      <Txt kind="small" color="muted" style={{ marginTop: 8 }}>The dashed line is 75%.</Txt>
    </View>
  );
}

// Which weekdays the absences fall on.
export function WeekdayPattern({ weekdays }) {
  const theme = useTheme();
  const held = weekdays.filter((d) => d.total > 0);
  if (!held.length) return <Txt color="muted">No lectures yet.</Txt>;
  const worst = [...held].sort((a, b) => b.absent / b.total - a.absent / a.total)[0];
  return (
    <View style={{ gap: 8 }}>
      {held.map((d) => {
        const rate = Math.round((d.absent / d.total) * 100);
        return (
          <View key={d.day} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Txt kind="strong" style={{ width: 40 }}>{d.day}</Txt>
            <View style={{ flex: 1 }}>
              <Meter percentage={rate} color={theme.absent} height={6} mark="transparent" />
            </View>
            <Txt kind="small" color="muted" style={{ width: 86, textAlign: 'right' }}>{d.absent} of {d.total} missed</Txt>
          </View>
        );
      })}
      {worst.absent > 0 && (
        <Txt kind="small" color="muted" style={{ marginTop: 4 }}>
          Most lectures are missed on {worst.day}.
        </Txt>
      )}
    </View>
  );
}

// Every subject, lowest attendance first. `mine` marks subjects the viewing teacher teaches.
export function SubjectList({ subjects, picked, onPick, mine = [] }) {
  const theme = useTheme();
  if (!subjects.length) return <Txt color="muted">No lectures yet.</Txt>;
  return subjects.map((s, i) => {
    const on = picked === s.subject;
    return (
      <Press
        key={s.subject}
        onPress={() => onPick?.(on ? 'all' : s.subject)}
        accessibilityState={{ selected: on }}
        style={{
          paddingVertical: 12, paddingHorizontal: 12, marginHorizontal: -12, borderRadius: theme.radius.medium,
          backgroundColor: on ? theme.primarySoft : 'transparent',
        }}
      >
        <Enter order={i}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 }}>
            <Txt kind="strong" style={{ flex: 1 }}>{s.subject}</Txt>
            {mine.some((m) => m.toLowerCase() === s.subject.toLowerCase()) && <Pill text="You teach" tone="primary" />}
            <Txt kind="strong" color={s.isDefaulter ? 'absent' : 'text'}>{s.percentage}%</Txt>
          </View>
          <Meter percentage={s.percentage} color={s.isDefaulter ? theme.absent : theme.primary} height={6} />
          <Txt kind="small" color="muted">
            {s.attendedClasses} of {s.totalClasses} attended, {s.absent} missed
            {s.lastAbsent ? `, last on ${shortDay(s.lastAbsent)}` : ''}
          </Txt>
        </Enter>
      </Press>
    );
  });
}

// The absences, grouped by month, newest first.
export function AbsenceList({ report, subject = 'all', onSubject }) {
  const theme = useTheme();
  const [limit, setLimit] = useState(30);
  const wholeDays = useMemo(() => new Set(report.days.fullyAbsent), [report]);
  const shown = report.absences.filter((a) => subject === 'all' || a.subject === subject);
  const months = useMemo(() => {
    const groups = new Map();
    for (const a of shown.slice(0, limit)) groups.set(a.date.slice(0, 7), [...(groups.get(a.date.slice(0, 7)) || []), a]);
    return [...groups];
  }, [shown, limit]);

  const subjects = [...new Set(report.absences.map((a) => a.subject))];
  return (
    <View>
      {subjects.length > 1 && onSubject && (
        <Choices
          options={[{ value: 'all', label: 'All' }, ...subjects.map((s) => ({ value: s, label: s }))]}
          value={subject}
          onChange={onSubject}
        />
      )}
      {!shown.length ? (
        <Empty icon="checkmark-done-outline" title="No absences" text={subject === 'all' ? 'Not a single lecture missed this year.' : `No ${subject} lecture missed.`} />
      ) : months.map(([month, list]) => (
        <View key={month} style={{ marginBottom: 14 }}>
          <Txt kind="small" color="muted" style={{ marginBottom: 4 }}>{monthTitle(month)}, {plural(list.length, 'absence')}</Txt>
          {list.map((a, i) => (
            <View
              key={a.sessionId}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11,
                borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
              }}
            >
              <View style={{ width: 46, alignItems: 'center', paddingVertical: 4, borderRadius: theme.radius.small, backgroundColor: theme.absentSoft }}>
                <Txt kind="strong" color="absent">{Number(a.date.slice(8))}</Txt>
                <Txt kind="small" color="absent" style={{ fontSize: 11 }}>{shortDay(a.date).slice(0, 3)}</Txt>
              </View>
              <View style={{ flex: 1 }}>
                <Txt kind="strong">{a.subject}</Txt>
                <Txt kind="small" color="muted">{clock(a.openedAt)}{a.teacherName ? `, ${a.teacherName}` : ''}</Txt>
              </View>
              {wholeDays.has(a.date) && <Pill text="Whole day" tone="partial" />}
            </View>
          ))}
        </View>
      ))}
      {shown.length > limit && (
        <Press onPress={() => setLimit(limit + 30)} style={{ paddingVertical: 12, alignItems: 'center' }}>
          <Txt kind="strong" color="primary">Show older absences ({shown.length - limit} more)</Txt>
        </Press>
      )}
    </View>
  );
}
