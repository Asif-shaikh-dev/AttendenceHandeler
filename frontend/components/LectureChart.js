// One column per lecture: how much of the class came. Tap a column for its numbers.
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { clock, shortDay } from '../utils/format';
import { RADIUS, useTheme } from '../theme';
import { Empty, Txt } from './ui';

const HEIGHT = 150;
const COLUMN = 34;
const percentOf = (l) => (l.total ? Math.round((l.present / l.total) * 100) : 0);

// `lectures` is oldest first: [{ sessionId, date, openedAt, present, total }]
export default function LectureChart({ lectures }) {
  const theme = useTheme();
  const scroll = useRef(null);
  const [picked, setPicked] = useState(null);
  if (!lectures.length) return <Empty icon="bar-chart-outline" title="No lectures in this period" />;

  const current = lectures.find((l) => l.sessionId === picked) || lectures[lectures.length - 1];
  const line = (percent, required) => (
    <View
      key={percent}
      pointerEvents="none"
      style={{
        position: 'absolute', left: 0, right: 0, top: HEIGHT * (1 - percent / 100),
        height: required ? 2 : 1, backgroundColor: required ? theme.text : theme.border,
      }}
    />
  );

  return (
    <View style={{ backgroundColor: theme.surface, borderRadius: RADIUS.large, borderWidth: 1, borderColor: theme.border, padding: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 20 }}>
        <View style={{ flex: 1 }}>
          <Txt kind="title">{current.present} of {current.total} came</Txt>
          <Txt kind="small" color="muted">{shortDay(current.date)}, {clock(current.openedAt)}</Txt>
        </View>
        <Txt kind="title">{percentOf(current)}%</Txt>
      </View>

      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 40, height: HEIGHT }}>
          {[100, 75, 0].map((p) => (
            <Txt key={p} kind="small" color="muted" style={{ position: 'absolute', top: HEIGHT * (1 - p / 100) - 10 }}>{p}%</Txt>
          ))}
        </View>
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <View style={{ flexGrow: 1 }}>
            <View style={{ height: HEIGHT, flexDirection: 'row', alignItems: 'flex-end' }}>
              {line(100)}
              {line(0)}
              {lectures.map((l) => {
                const on = l.sessionId === current.sessionId;
                return (
                  <Pressable
                    key={l.sessionId}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${shortDay(l.date)}, ${l.present} of ${l.total} came`}
                    onPress={() => setPicked(l.sessionId)}
                    style={{ width: COLUMN, height: HEIGHT, alignItems: 'center', justifyContent: 'flex-end' }}
                  >
                    <View
                      style={{
                        width: 20, height: Math.max(2, (HEIGHT * percentOf(l)) / 100),
                        borderTopLeftRadius: 4, borderTopRightRadius: 4,
                        backgroundColor: theme.primary, opacity: on ? 1 : 0.55,
                      }}
                    />
                  </Pressable>
                );
              })}
              {line(75, true)}
            </View>
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              {lectures.map((l) => (
                <Txt
                  key={l.sessionId}
                  kind="small"
                  center
                  color={l.sessionId === current.sessionId ? 'text' : 'muted'}
                  maxFontSizeMultiplier={1}
                  style={{ width: COLUMN, fontSize: 12 }}
                >
                  {Number(l.date.slice(8))}
                </Txt>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>
      <Txt kind="small" color="muted" style={{ marginTop: 10 }}>The dark line is 75%. Tap a column to see that lecture.</Txt>
    </View>
  );
}
