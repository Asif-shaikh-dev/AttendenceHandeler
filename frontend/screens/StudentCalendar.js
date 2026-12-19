import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { Directions, Gesture, GestureDetector } from 'react-native-gesture-handler';
import api from '../config/api';
import { clock, dayKey, dayTitle, monthGrid, monthKey, monthTitle, plural, shiftMonth } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import useLoad from '../hooks/useLoad';
import { Enter, IconButton, LoadError, Loading, Pill, Press, Screen, Txt } from '../components/ui';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_BARS = 6;

const STATUS = {
  present: { word: 'Present', icon: 'checkmark', tone: 'present' },
  absent: { word: 'Absent', icon: 'close', tone: 'absent' },
  open: { word: 'Open now', icon: 'time-outline', tone: 'partial' },
};

// "present", "absent" or "partial" for the whole day; null when nothing is decided yet.
const dayStatus = (lectures) => {
  const decided = lectures.filter((l) => l.status !== 'open');
  if (!decided.length) return null;
  const present = decided.filter((l) => l.status === 'present').length;
  if (present === decided.length) return 'present';
  return present ? 'partial' : 'absent';
};

// One bar per lecture: filled when attended, hollow when missed.
function LectureBars({ lectures, color }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2, height: 10, alignItems: 'flex-end' }}>
      {lectures.slice(0, MAX_BARS).map((l) => (
        <View
          key={l.sessionId}
          style={{
            width: 5, height: 10, borderRadius: 2, borderWidth: 1.2, borderColor: color,
            backgroundColor: l.status === 'present' ? color : 'transparent',
          }}
        />
      ))}
    </View>
  );
}

function Day({ day, lectures, selected, today, onPress }) {
  const theme = useTheme();
  const status = dayStatus(lectures);
  const bar = selected ? theme.onPrimary : theme[status] || theme.muted;
  const summary = lectures.length
    ? `${lectures.filter((l) => l.status === 'present').length} of ${plural(lectures.length, 'lecture')} attended`
    : 'no lectures';
  return (
    <Press
      onPress={() => onPress(day)}
      accessibilityLabel={`${dayTitle(day)}, ${summary}`}
      accessibilityState={{ selected }}
      style={{
        flex: 1, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 4,
        backgroundColor: selected ? theme.primary : status ? theme[`${status}Soft`] : 'transparent',
        borderWidth: 2, borderColor: today && !selected ? theme.primary : 'transparent',
      }}
    >
      <Txt kind="strong" color={selected ? 'onPrimary' : status || today ? 'text' : 'muted'}>{Number(day.slice(8))}</Txt>
      <LectureBars lectures={lectures} color={bar} />
    </Press>
  );
}

function Legend() {
  const theme = useTheme();
  const item = (filled, text) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View
        style={{
          width: 6, height: 12, borderRadius: 2, borderWidth: 1.2, borderColor: theme.text,
          backgroundColor: filled ? theme.text : 'transparent',
        }}
      />
      <Txt kind="small" color="muted">{text}</Txt>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: 14 }}>
      {item(true, 'Lecture attended')}
      {item(false, 'Lecture missed')}
    </View>
  );
}

function DayLectures({ day, lectures }) {
  const theme = useTheme();
  if (!lectures.length) {
    return <Txt color="muted">{day > dayKey() ? 'This day has not come yet.' : 'No lectures were held on this day.'}</Txt>;
  }
  return lectures.map((l, i) => {
    const { word, icon, tone } = STATUS[l.status];
    return (
      <Enter
        key={l.sessionId}
        order={i}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14,
          borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
        }}
      >
        <Txt kind="small" color="muted" style={{ width: 68, fontVariant: ['tabular-nums'] }}>{clock(l.openedAt)}</Txt>
        <View style={{ flex: 1 }}>
          <Txt kind="strong">{l.subject}</Txt>
          <Txt kind="small" color="muted">{l.teacherName}</Txt>
        </View>
        <Pill text={word} icon={icon} tone={tone} />
      </Enter>
    );
  });
}

export default function StudentCalendar() {
  const theme = useTheme();
  const thisMonth = monthKey();
  const today = dayKey();
  const [month, setMonth] = useState(thisMonth);
  const [selected, setSelected] = useState(today);
  const direction = useRef(1);

  const load = useCallback(async () => (await api.get('/students/me/calendar', { params: { month } })).data, [month]);
  const { data, error, reload } = useLoad(load);
  const shown = data?.month === month ? data : null; // not the previous month's days

  const go = (by) => {
    const next = shiftMonth(month, by);
    if (next > thisMonth) return;
    direction.current = by;
    setMonth(next);
    setSelected(next === thisMonth ? today : null);
  };
  const swipe = Gesture.Race(
    Gesture.Fling().direction(Directions.RIGHT).runOnJS(true).onStart(() => go(-1)),
    Gesture.Fling().direction(Directions.LEFT).runOnJS(true).onStart(() => go(1)),
  );
  const Slide = direction.current > 0 ? FadeInRight : FadeInLeft;

  return (
    <Screen inTabs>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">{monthTitle(month)}</Txt>
          <Txt color="muted">
            {!shown ? ' ' : shown.totalClasses
              ? `${shown.attendedClasses} of ${plural(shown.totalClasses, 'lecture')} attended`
              : 'No lectures held'}
          </Txt>
        </View>
        <IconButton icon="chevron-back" label="Previous month" onPress={() => go(-1)} />
        <IconButton icon="chevron-forward" label="Next month" onPress={() => go(1)} disabled={month === thisMonth} />
      </View>

      <View style={{ flexDirection: 'row', marginTop: 20, marginBottom: 8 }}>
        {WEEK.map((d) => <Txt key={d} kind="small" color="muted" center style={{ flex: 1 }}>{d}</Txt>)}
      </View>

      <GestureDetector gesture={swipe}>
        <Animated.View key={month} entering={Slide.duration(240)} style={{ gap: 4 }}>
          {monthGrid(month).map((week, w) => (
            <View key={w} style={{ flexDirection: 'row', gap: 4 }}>
              {week.map((day, i) => (day ? (
                <Day
                  key={day}
                  day={day}
                  lectures={shown?.days[day] || []}
                  selected={day === selected}
                  today={day === today}
                  onPress={setSelected}
                />
              ) : <View key={i} style={{ flex: 1 }} />))}
            </View>
          ))}
        </Animated.View>
      </GestureDetector>
      <Legend />

      <View style={{ marginTop: 22, padding: 18, borderRadius: RADIUS.large, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
        {error ? (
          <LoadError message={error} onRetry={() => reload()} />
        ) : !shown ? (
          <Loading rows={2} height={48} />
        ) : selected ? (
          <View key={selected}>
            <Txt kind="heading" accessibilityRole="header" style={{ marginBottom: 6 }}>{dayTitle(selected)}</Txt>
            <DayLectures day={selected} lectures={shown.days[selected] || []} />
          </View>
        ) : (
          <Txt color="muted" center>Tap a day to see its lectures.</Txt>
        )}
      </View>
    </Screen>
  );
}
