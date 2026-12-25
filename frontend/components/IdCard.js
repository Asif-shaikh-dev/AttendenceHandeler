// The student's ID card: a floating pass with ticket notches, in the colours of the theme.
//
// Tap it to turn it over. Press it and it tilts towards the finger; drag it and it springs back.
// Both faces share one angle, and the light and the shadow follow that angle too, so the card
// turns as one solid thing. Every movement runs on the UI thread (Reanimated worklets).
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { DEPARTMENTS, yearLabel } from '../utils/classes';
import { barcode } from '../utils/barcode';
import { attendanceAdvice, initials, shortDay } from '../utils/format';
import { FONT, useTheme } from '../theme';
import { Mark } from './Brand';
import { Meter, Txt } from './ui';

const PAD = 20;
const NOTCH = 9;
const NOTCH_AT = 0.76; // how far down the notches and the dashed line are
const PERSPECTIVE = 1000;
const FLIP = { duration: 750, easing: Easing.bezier(0.3, 0.9, 0.3, 1) };
const BOUNCE = { stiffness: 160, damping: 12.5, mass: 1 };
const TILT = { stiffness: 180, damping: 18, mass: 1 };

// The academic year starts in June: "2026-27".
const sessionLabel = (date = new Date()) => {
  const start = date.getMonth() >= 5 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

// Past `limit` the card still follows the finger, but more and more slowly.
const rubber = (value, limit) => {
  'worklet';
  const size = Math.abs(value);
  return size <= limit ? value : Math.sign(value) * (limit + (size - limit) * 0.22);
};
const clamp = (value, limit) => {
  'worklet';
  return Math.max(-limit, Math.min(limit, value));
};

// A rounded card with a half circle cut out of each side.
const ticket = (w, h, r) => {
  const y = h * NOTCH_AT;
  return `M${r} 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${y - NOTCH} A${NOTCH} ${NOTCH} 0 0 0 ${w} ${y + NOTCH}`
    + ` V${h - r} A${r} ${r} 0 0 1 ${w - r} ${h} H${r} A${r} ${r} 0 0 1 0 ${h - r}`
    + ` V${y + NOTCH} A${NOTCH} ${NOTCH} 0 0 0 0 ${y - NOTCH} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`;
};

const Label = ({ children, color = 'onHeroMuted', style }) => (
  <Txt numberOfLines={1} color={color} style={[{ fontFamily: FONT.semibold, fontSize: 11, lineHeight: 15, letterSpacing: 1.1 }, style]}>
    {children}
  </Txt>
);

const Fact = ({ label, value, style }) => (
  <View style={style}>
    <Label>{label}</Label>
    <Txt kind="strong" color="onHero" numberOfLines={1}>{value}</Txt>
  </View>
);

// The background, the header and the dashed line, the same on both sides.
function Face({ id, width, height, title, right, glowAt, light, foot, children }) {
  const theme = useTheme();
  const shape = ticket(width, height, theme.radius.large);
  const line = height * NOTCH_AT;
  const size = width * 1.7;
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.large, overflow: 'hidden' }]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}-shade`} x1="0.2" y1="0" x2="0.7" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.13} />
            <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.46" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0.38} />
          </LinearGradient>
          <RadialGradient id={`${id}-glow`} cx={glowAt[0]} cy={glowAt[1]} r="0.6">
            <Stop offset="0" stopColor={theme.heroFill} stopOpacity={0.32} />
            <Stop offset="1" stopColor={theme.heroFill} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Path d={shape} fill={theme.hero} />
        <Path d={shape} fill={`url(#${id}-shade)`} />
        <Path d={shape} fill={`url(#${id}-glow)`} stroke="#FFFFFF" strokeOpacity={0.2} strokeWidth={1.5} />
        <Path d={`M${PAD} ${line} H${width - PAD}`} stroke="#FFFFFF" strokeOpacity={0.3} strokeDasharray="5 5" />
      </Svg>

      <View style={{ height: line, padding: PAD, paddingBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 12 }}>
          <Mark size={18} color={theme.onHero} tick={theme.heroFill} />
          <Label color="onHero" style={{ flex: 1 }}>{title}</Label>
          <Label>{right}</Label>
        </View>
        {children}
      </View>
      <View style={{ flex: 1, paddingHorizontal: PAD, justifyContent: 'center' }}>{foot}</View>

      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: (width - size) / 2, top: -size * 0.45, width: size, height: size }, light]}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id={`${id}-light`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.2} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id}-light)`} />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Front({ student, overall, ...face }) {
  const theme = useTheme();
  const code = useMemo(() => barcode(student._id || ''), [student._id]);
  const low = overall?.isDefaulter;
  return (
    <Face
      {...face}
      id="front"
      title="STUDENT PASS"
      right={sessionLabel()}
      glowAt={['0.1', '0.95']}
      foot={(
        <>
          <View style={{ flexDirection: 'row', gap: 16, marginBottom: 7 }}>
            <Fact label="ROLL NO." value={student.rollNo} style={{ minWidth: 70 }} />
            <Fact label="COURSE" value={DEPARTMENTS[student.department]?.name || student.department} style={{ flex: 1 }} />
            <Fact label="DIVISION" value={student.division} />
          </View>
          {/* The student's id in the database. Dark on white, with an empty edge, so scanners can read it. */}
          <View style={{ height: 38, borderRadius: 6, backgroundColor: '#FFFFFF', paddingVertical: 5 }}>
            <Svg width="100%" height="100%" viewBox={`-10 0 ${code.width + 20} 28`} preserveAspectRatio="none">
              {code.bars.map((bar) => <Rect key={bar.x} x={bar.x} width={bar.width} height={28} fill="#000000" />)}
            </Svg>
          </View>
        </>
      )}
    >
      <View
        style={{
          flex: 1, borderRadius: theme.radius.medium, overflow: 'hidden', backgroundColor: theme.heroTrack,
          borderWidth: 1, borderColor: '#FFFFFF2E', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <View style={{ position: 'absolute', right: -34, bottom: -44, opacity: 0.1 }}>
          <Mark size={210} color={theme.onHero} tick={theme.onHero} />
        </View>
        <Txt color="onHero" style={{ fontFamily: FONT.bold, fontSize: 76, lineHeight: 88, letterSpacing: -2 }}>{initials(student.name)}</Txt>
        {overall?.totalClasses > 0 && (
          <View
            style={{
              position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 7,
              backgroundColor: '#0F1115D9', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 5,
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: low ? '#FBBF24' : '#4ADE80' }} />
            <Label color="#FFFFFF" style={{ letterSpacing: 0.3 }}>{low ? 'Below 75%' : 'On track'}</Label>
          </View>
        )}
      </View>
      <Txt kind="title" color="onHero" numberOfLines={1} style={{ marginTop: 12 }}>{student.name}</Txt>
      <Label color="heroFill">{yearLabel(student).toUpperCase()}</Label>
    </Face>
  );
}

function Back({ report, ...face }) {
  const theme = useTheme();
  const overall = report?.overall;
  return (
    <Face
      {...face}
      id="back"
      title="ATTENDANCE"
      right={sessionLabel()}
      glowAt={['0.9', '0.1']}
      foot={(
        <>
          <Fact label="LAST ABSENT" value={report?.lastAbsent ? shortDay(report.lastAbsent.date) : report ? 'Never' : '--'} />
          <Txt kind="small" color="onHeroMuted" style={{ fontSize: 12, lineHeight: 16, marginTop: 4 }}>If found, return to the college office.</Txt>
        </>
      )}
    >
      <Txt kind="display" color="onHero" style={{ fontSize: 56, lineHeight: 64 }}>
        {overall?.totalClasses ? `${overall.percentage}%` : '--'}
      </Txt>
      <Txt kind="small" color="onHeroMuted" style={{ marginBottom: 6 }}>
        {overall?.totalClasses ? `${overall.attendedClasses} of ${overall.totalClasses} lectures attended` : 'No lectures yet'}
      </Txt>
      {overall && <Meter percentage={overall.percentage} color={theme.heroFill} track={theme.heroTrack} mark={theme.onHero} height={9} />}
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {overall?.totalClasses > 0 && <Txt kind="strong" color="onHero">{attendanceAdvice(overall)}</Txt>}
      </View>
      {report && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[['lectures missed', report.absentCount], ['days missed', report.days.fullyAbsent.length], ['present in a row', report.streaks.current]].map(([label, value]) => (
            <View key={label} style={{ flex: 1, padding: 9, borderRadius: theme.radius.small, backgroundColor: '#FFFFFF1F' }}>
              <Txt kind="heading" color="onHero">{value}</Txt>
              <Txt kind="small" color="onHeroMuted" style={{ fontSize: 12, lineHeight: 15 }}>{label}</Txt>
            </View>
          ))}
        </View>
      )}
    </Face>
  );
}

export default function IdCard({ student, report }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const [space, setSpace] = useState(0);
  const width = Math.min(304, Math.max(0, space - 24));
  const height = Math.round(width * 1.45);

  const x = useSharedValue(0);
  const y = useSharedValue(still ? 0 : 70);
  const float = useSharedValue(0);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const flip = useSharedValue(still ? 0 : -50); // degrees; every tap adds 180
  const target = useSharedValue(0);

  // Rises in while turning to face you, then floats.
  useEffect(() => {
    if (still || !width) return;
    y.value = withSpring(0, { stiffness: 90, damping: 14, mass: 1 });
    flip.value = withTiming(target.value, { duration: 1000, easing: Easing.out(Easing.cubic) });
    float.value = withRepeat(withTiming(-8, { duration: 2300, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [still, width, y, flip, float, target]);

  const turn = () => {
    'worklet';
    target.value += 180;
    flip.value = withTiming(target.value, still ? { duration: 1 } : FLIP);
  };

  const pan = usePanGesture({
    activeOffsetX: [-8, 8], // sideways drags the card
    failOffsetY: [-14, 14], // up and down scroll the page
    onBegin: (e) => {
      if (still) return;
      tiltY.value = withSpring(clamp((e.x / width) * 2 - 1, 1) * 12, TILT);
      tiltX.value = withSpring(clamp((e.y / height) * 2 - 1, 1) * -10, TILT);
    },
    onUpdate: (e) => {
      x.value = rubber(e.translationX, width * 0.3);
      y.value = rubber(e.translationY, 40);
      tiltY.value = clamp(e.translationX * 0.12 + e.velocityX * 0.008, 20);
      tiltX.value = clamp(-e.translationY * 0.1, 12);
    },
    onFinalize: (e) => {
      x.value = withSpring(0, { ...BOUNCE, velocity: clamp((e.velocityX || 0) * 0.35, 1200) });
      y.value = withSpring(0, { ...BOUNCE, velocity: clamp((e.velocityY || 0) * 0.35, 900) });
      tiltX.value = withSpring(0, TILT);
      tiltY.value = withSpring(0, TILT);
    },
  });
  const tap = useTapGesture({ maxDuration: 300, onActivate: () => { turn(); } });
  const gesture = useCompetingGestures(pan, tap);

  const angle = useDerivedValue(() => flip.value + tiltY.value);
  const facing = useDerivedValue(() => Math.cos((angle.value * Math.PI) / 180)); // 1 front, 0 edge, -1 back

  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value + float.value }] }));
  const front = useAnimatedStyle(() => ({
    opacity: facing.value >= 0 ? 1 : 0,
    transform: [{ perspective: PERSPECTIVE }, { rotateX: `${tiltX.value}deg` }, { rotateY: `${angle.value}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: facing.value < 0 ? 1 : 0,
    transform: [{ perspective: PERSPECTIVE }, { rotateX: `${tiltX.value}deg` }, { rotateY: `${angle.value + 180}deg` }],
  }));
  // The shadow narrows as the card turns on its edge.
  const shadow = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.03, Math.abs(facing.value) * 0.94) }] }));
  // The light slides across as the card turns.
  const light = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.sin((angle.value * Math.PI) / 180) * Math.sign(facing.value || 1) * width * 0.9 },
      { translateY: tiltX.value * 6 },
    ],
  }));

  const face = { width, height, light };
  return (
    <View
      onLayout={(e) => setSpace(e.nativeEvent.layout.width)}
      style={{ alignItems: 'center', paddingTop: 14, paddingBottom: 34 }}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Student ID card of ${student.name}, roll number ${student.rollNo}. Tap to turn it over.`}
      onAccessibilityTap={turn}
    >
      {width > 0 && (
        <GestureDetector gesture={gesture}>
          <Animated.View style={[{ width, height }, move]}>
            <Animated.View
              // Smaller than the card, so it never shows from behind while the card turns.
              style={[{
                position: 'absolute', left: 14, right: 14, top: 34, bottom: 24, borderRadius: theme.radius.large,
                backgroundColor: theme.hero, boxShadow: `0px 24px 36px 6px ${theme.isDark ? '#000000A6' : `${theme.hero}73`}`,
              }, shadow]}
            />
            <Animated.View style={[StyleSheet.absoluteFill, back]}><Back report={report} {...face} /></Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, front]}><Front student={student} overall={report?.overall} {...face} /></Animated.View>
          </Animated.View>
        </GestureDetector>
      )}
    </View>
  );
}
