// The student's ID card, hanging from a lanyard.
//
// It drops in and swings when the page opens. Drag it sideways and it swings like a pendulum
// when let go; tap it to turn it over. Every movement runs on the UI thread (Reanimated
// worklets), so it stays smooth while the rest of the page loads.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { initials, shortDay } from '../utils/format';
import { FONT, RADIUS, useTheme } from '../theme';
import { Meter, Txt } from './ui';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const STRAP = 96; // visible lanyard above the clip
const CLIP = 26; // height of the metal clip above the card
const SPREAD = 34; // how far apart the two straps start at the top
const SWING = { damping: 6.5, stiffness: 70, mass: 1 }; // a few gentle swings, then rest
const SETTLE = { damping: 12, stiffness: 120, mass: 1 };
const FLIP_MS = 650;

// The academic year starts in June: "2026-27".
const sessionLabel = (date = new Date()) => {
  const start = date.getMonth() >= 5 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

// Bars of a barcode, the same every time for the same student.
const barcode = (seed) => {
  let n = 0;
  for (const ch of String(seed)) n = (n * 31 + ch.charCodeAt(0)) % 2147483647;
  return Array.from({ length: 34 }, () => {
    n = (n * 48271) % 2147483647;
    return 1 + (n % 3);
  });
};

// Past `limit` the card still follows the finger, but more and more slowly.
const rubber = (value, limit) => {
  'worklet';
  const size = Math.abs(value);
  return size <= limit ? value : Math.sign(value) * (limit + (size - limit) * 0.22);
};

function Band({ title, right }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.hero, paddingTop: 22, paddingBottom: 46, paddingHorizontal: 18 }}>
      {/* the slot the clip goes through */}
      <View
        style={{
          position: 'absolute', top: 8, alignSelf: 'center', width: 44, height: 8, borderRadius: 4,
          backgroundColor: theme.bg, opacity: 0.9,
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <View>
          <Txt kind="small" color="onHeroMuted" style={{ letterSpacing: 2, fontSize: 11 }}>ATTENDIFY</Txt>
          <Txt kind="strong" color="onHero">{title}</Txt>
        </View>
        {right}
      </View>
    </View>
  );
}

function Front({ student, width }) {
  const theme = useTheme();
  const bars = useMemo(() => barcode(`${student.email}${student.rollNo}`), [student.email, student.rollNo]);
  const facts = [
    ['Roll no.', student.rollNo],
    ['Division', student.division],
    ['Course', DEPARTMENTS[student.department]?.name || student.department],
    ['Session', sessionLabel()],
  ];
  return (
    <View style={{ flex: 1 }}>
      <Band
        title="Student ID card"
        right={<Ionicons name="school" size={24} color={theme.onHeroMuted} />}
      />
      <View style={{ alignItems: 'center', marginTop: -40 }}>
        <View
          style={{
            width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center',
            backgroundColor: theme.heroFill, borderWidth: 4, borderColor: theme.surface,
          }}
        >
          <Txt kind="title" color="hero">{initials(student.name)}</Txt>
        </View>
        <Txt kind="heading" center numberOfLines={1} style={{ marginTop: 10, paddingHorizontal: 16 }}>{student.name}</Txt>
        <Txt kind="small" color="muted" center numberOfLines={1}>{yearLabel(student)}</Txt>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 18, marginTop: 14, rowGap: 10 }}>
        {facts.map(([label, value]) => (
          <View key={label} style={{ width: '50%' }}>
            <Txt kind="small" color="muted" style={{ fontSize: 12 }}>{label}</Txt>
            <Txt kind="strong" numberOfLines={1}>{value}</Txt>
          </View>
        ))}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 30, paddingHorizontal: 18, marginBottom: 6, gap: 2, overflow: 'hidden' }}>
        {bars.map((w, i) => (
          <View key={i} style={{ width: w, height: '100%', backgroundColor: i % 2 ? 'transparent' : theme.text }} />
        ))}
      </View>
      <Txt kind="small" color="muted" center style={{ fontSize: 11, marginBottom: 12, letterSpacing: 1.5, maxWidth: width }}>
        {student.department}-{student.year}-{student.division}-{String(student.rollNo).padStart(3, '0')}
      </Txt>
    </View>
  );
}

function Back({ report }) {
  const theme = useTheme();
  const overall = report?.overall;
  const rows = report ? [
    ['Lectures missed', report.absentCount],
    ['Whole days missed', report.days.fullyAbsent.length],
    ['Present in a row', report.streaks.current],
    ['Last absent', report.lastAbsent ? shortDay(report.lastAbsent.date) : 'Never'],
  ] : [];
  return (
    <View style={{ flex: 1 }}>
      <Band title="Attendance this year" right={<Ionicons name="stats-chart" size={22} color={theme.onHeroMuted} />} />
      <View style={{ paddingHorizontal: 18, marginTop: -30 }}>
        <View style={{ backgroundColor: theme.surface, borderRadius: RADIUS.medium, padding: 14, borderWidth: 1, borderColor: theme.border }}>
          <Txt kind="display" style={{ fontSize: 38, lineHeight: 44 }}>
            {overall?.totalClasses ? `${overall.percentage}%` : '--'}
          </Txt>
          {overall && <Meter percentage={overall.percentage} color={overall.isDefaulter ? theme.absent : theme.primary} height={7} />}
          <Txt kind="small" color="muted">
            {overall?.totalClasses ? `${overall.attendedClasses} of ${overall.totalClasses} lectures attended` : 'No lectures yet'}
          </Txt>
        </View>
        <View style={{ marginTop: 10 }}>
          {rows.map(([label, value], i) => (
            <View
              key={label}
              style={{
                flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7,
                borderTopWidth: i ? 1 : 0, borderTopColor: theme.border,
              }}
            >
              <Txt kind="small" color="muted">{label}</Txt>
              <Txt kind="small" style={{ fontFamily: FONT.semibold }}>{value}</Txt>
            </View>
          ))}
        </View>
      </View>
      <View style={{ flex: 1 }} />
      <Txt kind="small" color="muted" center style={{ fontSize: 11, marginBottom: 14, paddingHorizontal: 18 }}>
        If found, please return to the college office.
      </Txt>
    </View>
  );
}

// `fromTop`: the lanyard starts at the very top of the screen (pass the top padding of the page).
export default function LanyardCard({ student, report, fromTop = 0 }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const [width, setWidth] = useState(0);
  const cardWidth = Math.min(270, Math.max(0, width - 64));
  const cardHeight = Math.round(cardWidth * 1.5);
  const strap = STRAP + fromTop;
  const height = strap + CLIP + cardHeight + 18;

  const x = useSharedValue(0); // the clip's distance from where it hangs at rest
  const y = useSharedValue(still ? 0 : -900); // starts above the screen
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const flip = useSharedValue(0); // 0 front, 180 back
  const turned = useSharedValue(0);

  // Drop in, bounce once, then a small swing.
  useEffect(() => {
    if (still || !cardWidth) return;
    y.value = withSpring(0, { damping: 11, stiffness: 85, mass: 1 });
    x.value = withDelay(260, withSpring(0, { ...SWING, velocity: 260 }));
  }, [still, cardWidth, x, y]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-8, 8]) // sideways starts a swing
      .failOffsetY([-14, 14]) // up and down scroll the page
      .onStart(() => {
        startX.value = x.value;
        startY.value = y.value;
      })
      .onUpdate((e) => {
        x.value = rubber(startX.value + e.translationX, cardWidth * 0.55);
        y.value = Math.min(110, Math.max(-strap * 0.45, startY.value + e.translationY * 0.55));
      })
      .onEnd((e) => {
        x.value = withSpring(0, { ...SWING, velocity: e.velocityX });
        y.value = withSpring(0, { ...SETTLE, velocity: e.velocityY * 0.5 });
      });

    const tap = Gesture.Tap()
      .maxDuration(300)
      .onEnd((_e, success) => {
        if (!success) return;
        turned.value = turned.value ? 0 : 1;
        flip.value = withTiming(turned.value * 180, { duration: still ? 1 : FLIP_MS, easing: Easing.inOut(Easing.cubic) });
        if (!still) x.value = withSpring(0, { ...SWING, velocity: turned.value ? 140 : -140 }); // the turn sets it swinging
      });

    return Gesture.Exclusive(pan, tap);
  }, [cardWidth, strap, still, x, y, startX, startY, flip, turned]);

  // The card hangs along the line of the lanyard, like a pendulum.
  const hang = useAnimatedStyle(() => {
    const angle = Math.atan2(x.value, Math.max(strap + y.value, 40)); // upright while it falls in
    return {
      transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${-angle * 0.9}rad` }],
    };
  });

  const front = useAnimatedStyle(() => ({
    opacity: flip.value < 90 ? 1 : 0,
    transform: [
      { perspective: 1100 },
      { rotateY: `${flip.value}deg` },
      { scale: interpolate(flip.value, [0, 90, 180], [1, 0.94, 1]) },
    ],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: flip.value >= 90 ? 1 : 0,
    transform: [
      { perspective: 1100 },
      { rotateY: `${flip.value - 180}deg` },
      { scale: interpolate(flip.value, [0, 90, 180], [1, 0.94, 1]) },
    ],
  }));

  // Two straps from the top meet at the clip; they bend a little as the card moves.
  const center = width / 2;
  const straps = useAnimatedProps(() => {
    const endX = center + x.value;
    const endY = strap + y.value + 6;
    const bend = x.value * 0.35;
    return {
      d: `M ${center - SPREAD} -4 Q ${center - SPREAD * 0.6 + bend} ${endY * 0.55} ${endX - 6} ${endY}`
        + ` M ${center + SPREAD} -4 Q ${center + SPREAD * 0.6 + bend} ${endY * 0.55} ${endX + 6} ${endY}`,
    };
  });

  const card = {
    position: 'absolute', top: 0, left: 0, width: cardWidth, height: cardHeight, borderRadius: RADIUS.large,
    backgroundColor: theme.surface, overflow: 'hidden', backfaceVisibility: 'hidden',
    borderWidth: 1, borderColor: theme.border,
  };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: width ? height : 0, marginTop: -fromTop }}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Student ID card of ${student.name}, roll number ${student.rollNo}. Tap to turn it over.`}
    >
      {width > 0 && (
        <>
          <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
            <AnimatedPath animatedProps={straps} stroke={theme.primary} strokeWidth={13} strokeLinecap="round" fill="none" />
            <AnimatedPath
              animatedProps={straps}
              stroke={theme.onPrimary}
              strokeOpacity={0.35}
              strokeWidth={1.5}
              strokeDasharray="5 6"
              fill="none"
            />
          </Svg>

          <GestureDetector gesture={gesture}>
            <Animated.View
              style={[{
                position: 'absolute', top: strap, left: center - cardWidth / 2, width: cardWidth,
                height: CLIP + cardHeight, transformOrigin: '50% 0%',
              }, hang]}
            >
              {/* the metal clip */}
              <View style={{ alignItems: 'center', height: CLIP }}>
                <View style={{ width: 22, height: 14, borderRadius: 7, borderWidth: 3, borderColor: theme.muted }} />
                <View style={{ width: 16, height: 14, borderRadius: 3, backgroundColor: theme.muted, marginTop: -2 }} />
              </View>
              <View
                style={{
                  width: cardWidth, height: cardHeight, marginTop: -4,
                  shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 10 },
                  elevation: 10, borderRadius: RADIUS.large,
                }}
                renderToHardwareTextureAndroid
              >
                <Animated.View style={[card, front]}>
                  <Front student={student} width={cardWidth} />
                </Animated.View>
                <Animated.View style={[card, back]} pointerEvents="none">
                  <Back report={report} />
                </Animated.View>
              </View>
            </Animated.View>
          </GestureDetector>
        </>
      )}
    </View>
  );
}
