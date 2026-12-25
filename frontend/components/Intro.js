// The opening animation, shown once each time the app starts.
//
// It begins as the phone's own splash screen ends: a student without the tick (assets/splash-icon.png,
// same place, same size). The tick is drawn, the letters slide up from behind an edge one by one,
// the dot of the i is ticked, and the page rolls up like a shutter. Skipped when the phone asks
// for less motion.
import React, { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, interpolateColor, runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSequence, withTiming,
} from 'react-native-reanimated';
import { Path } from 'react-native-svg';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { FONT } from '../theme';
import { useLook } from '../theme/look';
import { LOOKS } from '../theme/themes';
import { Mark, Wordmark, wordHeight } from './Brand';
import { DOT, LETTERS, MARK_STROKE, TICK } from './brandArt';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const SPLASH = '#53195D'; // the splash colour in app.json
const MARK = 132; // the splash imageWidth in app.json
const GAP = 22;

const TICK_AT = 250;
const LETTERS_AT = 620;
const LETTER_STEP = 45;
const DOT_AT = LETTERS_AT + LETTERS.length * LETTER_STEP + 260;
const ROLL_AT = DOT_AT + 800;
const ROLL_MS = 620;

const out = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.76, 0, 0.24, 1);

// A line that draws itself from its start to its end.
function DrawnPath({ d, length, at, duration, stroke, width }) {
  const drawn = useSharedValue(0);
  useEffect(() => {
    drawn.value = withDelay(at, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
  }, [drawn, at, duration]);
  // Fully hidden at the start, or the round end of the line would show as a dot.
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - drawn.value), strokeOpacity: drawn.value > 0.001 ? 1 : 0,
  }));
  return (
    <AnimatedPath
      d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
      strokeDasharray={[length, length * 2]} animatedProps={animatedProps}
    />
  );
}

function Letter({ index, width, color }) {
  const height = wordHeight(width);
  const up = useSharedValue(0);
  useEffect(() => {
    up.value = withDelay(LETTERS_AT + index * LETTER_STEP, withTiming(1, { duration: 620, easing: out }));
  }, [up, index]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - up.value) * height * 1.05 }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Wordmark width={width} color={color} letters={[index]} />
    </Animated.View>
  );
}

function Opening({ onDone }) {
  const theme = LOOKS[useLook()].student;
  const { width, height } = useWindowDimensions();
  const wordWidth = Math.min(width * 0.68, 320);
  const wordTall = wordHeight(wordWidth);

  const colour = useSharedValue(0);
  const lift = useSharedValue(0); // the symbol makes room for the name
  const hop = useSharedValue(0);
  const tagline = useSharedValue(0);
  const roll = useSharedValue(0);
  const rollBehind = useSharedValue(0);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    colour.value = withTiming(1, { duration: 500 });
    // A small jump as the hand goes up.
    hop.value = withDelay(TICK_AT, withSequence(
      withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
    ));
    lift.value = withDelay(LETTERS_AT - 60, withTiming(1, { duration: 620, easing: inOut }));
    tagline.value = withDelay(DOT_AT, withTiming(1, { duration: 400 }));
    roll.value = withDelay(ROLL_AT, withTiming(1, { duration: ROLL_MS, easing: inOut }));
    rollBehind.value = withDelay(ROLL_AT + 110, withTiming(1, { duration: ROLL_MS, easing: inOut }, (finished) => {
      if (finished) runOnJS(onDone)();
    }));
  }, [colour, hop, lift, tagline, roll, rollBehind, onDone]);

  const page = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(colour.value, [0, 1], [SPLASH, theme.hero]),
    transform: [{ translateY: -roll.value * (height + 100) }],
  }));
  const behind = useAnimatedStyle(() => ({ transform: [{ translateY: -rollBehind.value * (height + 100) }] }));
  const symbol = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value * ((wordTall + GAP) / 2) - hop.value * 12 }],
  }));
  const line = useAnimatedStyle(() => ({ opacity: tagline.value, transform: [{ translateY: (1 - tagline.value) * 8 }] }));

  const sheet = { position: 'absolute', left: 0, right: 0, top: -60, bottom: -40, borderBottomLeftRadius: 40, borderBottomRightRadius: 40 };
  const wordTop = height / 2 + (MARK - wordTall + GAP) / 2;

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]} accessible accessibilityLabel="Attendify">
      <StatusBar style="light" />
      <Animated.View style={[sheet, { backgroundColor: theme.heroFill }, behind]} />
      <Animated.View style={[sheet, page]}>
        {/* The sheet is 60 taller at the top and 40 at the bottom, so its round corners show only as it rolls. */}
        <View style={{ position: 'absolute', top: 60, left: 0, right: 0, height }}>
          <Animated.View style={[{ position: 'absolute', left: (width - MARK) / 2, top: (height - MARK) / 2 }, symbol]}>
            <Mark
              size={MARK}
              color={theme.onHero}
              tick={<DrawnPath {...TICK} at={TICK_AT} duration={460} stroke={theme.heroFill} width={MARK_STROKE} />}
            />
          </Animated.View>
          <View style={{ position: 'absolute', top: wordTop, left: (width - wordWidth) / 2, width: wordWidth, height: wordTall, overflow: 'hidden' }}>
            {LETTERS.map((letter, i) => <Letter key={letter.x} index={i} width={wordWidth} color={theme.onHero} />)}
            <View style={StyleSheet.absoluteFill}>
              <Wordmark width={wordWidth} letters={[]}>
                <DrawnPath d={DOT.d} length={DOT.length} at={DOT_AT} duration={260} stroke={theme.heroFill} width={DOT.stroke} />
              </Wordmark>
            </View>
          </View>
          <Animated.Text
            style={[{ position: 'absolute', top: wordTop + wordTall + 16, left: 24, right: 24, textAlign: 'center', fontFamily: FONT.medium, fontSize: 16, color: theme.onHeroMuted }, line]}
          >
            Attendance, done in seconds
          </Animated.Text>
        </View>
      </Animated.View>
    </View>
  );
}

export default function Intro() {
  const lessMotion = useReducedMotion();
  const [done, setDone] = useState(lessMotion);
  useEffect(() => {
    if (lessMotion) SplashScreen.hideAsync().catch(() => {});
  }, [lessMotion]);
  const [finish] = useState(() => () => setDone(true));
  return done ? null : <Opening onDone={finish} />;
}
