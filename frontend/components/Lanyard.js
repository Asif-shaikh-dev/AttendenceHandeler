// A badge hanging from a lanyard: two printed straps come out of a slot and meet at a buckle, and a
// ring under it holds the card. Drag the card and the straps pull tight; flick it and it spins;
// tap it to turn it over. After "Lanyard Badge" by @kedhareswer (21st.dev), rebuilt for React Native.
//
// The straps are a rope of points joined by links (verlet physics). It all runs on the UI thread.
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, { useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { FONT, useTheme } from '../theme';

const CARD_WIDTH = 272; // the faces are laid out at this width and shrink on small phones
const LINKS = 7; // in each strap
const STEP = 1 / 120;
const GRAVITY = 2400;
const REPEATS = 12; // more keeps the straps from stretching, but costs more time
const PERSPECTIVE = 1100;
const SCRIPT = Platform.select({ ios: 'Snell Roundhand', default: 'cursive' });

// Points: 0..LINKS is the left strap (its last point is the buckle), then the right strap from its
// top down, then the ring, then the middle of the card.
const BUCKLE = LINKS;
const RIGHT = LINKS + 1;
const RING = LINKS * 2 + 1;
const CARD = RING + 1;
const LEFT_IDS = Array.from({ length: LINKS + 1 }, (_, i) => i);
const RIGHT_IDS = [...Array.from({ length: LINKS }, (_, i) => RIGHT + i), BUCKLE];

// ---- The print on the straps and the card ----

const round = (n) => Math.round(n * 100) / 100;
const oval = (x, y, rx, ry, degrees) => {
  const a = (degrees * Math.PI) / 180;
  const [dx, dy] = [-Math.sin(a) * ry, Math.cos(a) * ry];
  const to = (sign) => `${round(x + sign * dx)} ${round(y + sign * dy)}`;
  return `M${to(-1)} A${rx} ${ry} ${degrees} 0 1 ${to(1)} A${rx} ${ry} ${degrees} 0 1 ${to(-1)}`;
};
const at = (radius, degrees) => {
  const a = (degrees * Math.PI) / 180;
  return [round(Math.sin(a) * radius), round(-Math.cos(a) * radius)];
};
const turns = (n) => Array.from({ length: n }, (_, i) => (i * 360) / n);

// One path each, so a mandala costs almost nothing to draw. Radius 100, middle at 0,0.
const MANDALA_LINES = [
  ...[96, 86, 60, 25].map((r) => oval(0, 0, r, r, 0)),
  ...turns(16).map((d) => oval(...at(73, d), 6.5, 12, d)),
  ...turns(8).map((d) => `M${at(25, d)} C${at(40, d + 18)} ${at(51, d + 11)} ${at(58, d)} C${at(51, d - 11)} ${at(40, d - 18)} ${at(25, d)}`),
].join(' ');
const MANDALA_DOTS = [oval(0, 0, 6, 6, 0), ...turns(16).map((d) => oval(...at(91, d + 11.25), 1.8, 1.8, 0))].join(' ');

const MandalaShape = ({ color, line = 1.4 }) => (
  <>
    <Path d={MANDALA_LINES} fill="none" stroke={color} strokeWidth={line} />
    <Path d={MANDALA_DOTS} fill={color} />
  </>
);
export const Mandala = ({ size, color, style }) => (
  <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
    <Svg width={size} height={size} viewBox="-100 -100 200 200"><MandalaShape color={color} /></Svg>
  </View>
);

function Print({ length, width, color, ink, text, label }) {
  return (
    <>
      <Rect width={length} height={width} fill={color} />
      <G opacity={0.5}>
        {[0.15, 0.95].map((place, i) => (
          <G key={place} transform={`translate(${length * place} ${width * (i ? 0.15 : 0.85)}) scale(${width / 72})`}>
            <MandalaShape color={ink} line={2.4} />
          </G>
        ))}
      </G>
      <SvgText x={length * 0.4} y={width * 0.7} fill={ink} fontFamily={SCRIPT} fontSize={width * 0.62}>{text}</SvgText>
      <SvgText x={length * 0.4 - width * 0.5} y={width * 0.65} textAnchor="end" fill={ink} fontFamily={FONT.bold} fontSize={width * 0.38}>{label}</SvgText>
      <Path d={`M0 1.5 H${length} M0 ${width - 1.5} H${length}`} stroke={ink} strokeOpacity={0.4} />
    </>
  );
}

// ---- Physics ----

const measure = (space, width) => {
  const height = Math.round(width * 1.5);
  const strap = Math.round(width * 0.09);
  const ring = Math.round(width * 0.036);
  const clip = Math.round(width * 0.1);
  const middle = space / 2;
  const spread = width * 0.34;
  const top = -strap * 2;
  const buckle = width * 0.26;
  const low = strap * 1.7; // buckle to ring
  const faceTop = ring + clip * 0.6; // ring to the card
  return {
    width, height, strap, ring, clip, middle, spread, top, buckle, low, faceTop,
    link: Math.hypot(spread, buckle - top) / LINKS,
    arm: ring * 2 + clip + height * 0.55, // ring to the card's centre of mass
    total: buckle + low + faceTop + ring + height,
  };
};

// Every point as [x, y, x before, y before, how easily it moves]. 0 is fixed in place.
const hang = (m) => {
  'worklet';
  const points = [];
  const add = (x, y, w) => { points.push([x, y, x, y, w]); };
  for (let i = 0; i < LINKS; i++) add(m.middle - m.spread * (1 - i / LINKS), m.top + ((m.buckle - m.top) * i) / LINKS, i ? 3 : 0);
  add(m.middle, m.buckle, 1.4);
  for (let i = 0; i < LINKS; i++) add(m.middle + m.spread * (1 - i / LINKS), m.top + ((m.buckle - m.top) * i) / LINKS, i ? 3 : 0);
  add(m.middle, m.buckle + m.low, 0.8);
  add(m.middle, m.buckle + m.low + m.arm, 0.25);
  return points;
};

const pull = (a, b, length) => {
  'worklet';
  const weight = a[4] + b[4];
  if (!weight) return;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const distance = Math.sqrt(dx * dx + dy * dy) || 1e-6;
  const f = (distance - length) / (distance * weight);
  a[0] += dx * f * a[4];
  a[1] += dy * f * a[4];
  b[0] -= dx * f * b[4];
  b[1] -= dy * f * b[4];
};

const step = (sim, m, drag) => {
  'worklet';
  const p = sim.points;
  const ring = p[RING];
  const card = p[CARD];
  sim.time += STEP;
  ring[4] = drag.on ? 0 : 0.8;
  if (drag.on) {
    if (!sim.held) sim.held = [ring[0], ring[1]];
    ring[2] = ring[0];
    ring[3] = ring[1];
    ring[0] += (sim.held[0] + drag.x - ring[0]) * 0.35;
    ring[1] += (sim.held[1] + drag.y - ring[1]) * 0.35;
  } else {
    sim.held = null;
    // A little air in the room, so the badge is never perfectly still.
    card[0] += (22 * Math.sin(sim.time * 0.7) + 12 * Math.sin(sim.time * 1.9)) * STEP * STEP;
  }
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    if (a[4]) {
      const vx = (a[0] - a[2]) * 0.992;
      const vy = (a[1] - a[3]) * 0.992;
      a[2] = a[0];
      a[3] = a[1];
      a[0] += vx;
      a[1] += vy + GRAVITY * STEP * STEP;
    }
  }
  for (let k = 0; k < REPEATS; k++) {
    for (let i = 0; i < LINKS; i++) {
      pull(p[i], p[i + 1], m.link);
      pull(p[RIGHT + i], i === LINKS - 1 ? p[BUCKLE] : p[RIGHT + i + 1], m.link);
    }
    pull(p[BUCKLE], ring, m.low);
    pull(ring, card, m.arm);
  }
  // The card turns on the ring; the twist of the strap pulls it back to the side it should show.
  const drive = ((card[0] - card[2]) / STEP) * 0.03 + 0.6 * Math.sin(sim.time * 0.5);
  sim.speed += (-(sim.angle - sim.side) * 18 - sim.speed * 3.2 + drive) * STEP;
  sim.angle += sim.speed * STEP;
};

const poseOf = (points, angle) => {
  'worklet';
  const [ring, card] = [points[RING], points[CARD]];
  return { points: points.map((p) => [p[0], p[1]]), angle, swing: Math.atan2(card[0] - ring[0], card[1] - ring[1]) };
};

// ---- Parts ----

// One piece of strap, printed with its own slice of the pattern.
function Piece({ pose, from, to, index, length, width, print }) {
  const style = useAnimatedStyle(() => {
    const a = pose.value.points[from];
    const b = pose.value.points[to];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    return {
      transform: [
        { translateX: (a[0] + b[0] - length) / 2 },
        { translateY: (a[1] + b[1] - width) / 2 },
        { rotate: `${Math.atan2(dy, dx)}rad` },
        // A bit longer than the link, so no gap shows where the strap bends.
        { scaleX: (Math.sqrt(dx * dx + dy * dy) + 3) / length },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: length, height: width }, style]}>
      <Svg width={length} height={width} viewBox={`${index * length} 0 ${length} ${width}`}>{print}</Svg>
    </Animated.View>
  );
}

const Metal = ({ id }) => (
  <Defs>
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.3">
      <Stop offset="0" stopColor="#F2F3F5" />
      <Stop offset="0.45" stopColor="#B4B8BF" />
      <Stop offset="0.55" stopColor="#878C95" />
      <Stop offset="1" stopColor="#E8EAED" />
    </LinearGradient>
  </Defs>
);

function Buckle({ pose, strap }) {
  const size = strap * 1.7;
  const style = useAnimatedStyle(() => {
    const [b, r] = [pose.value.points[BUCKLE], pose.value.points[RING]];
    return {
      transform: [
        { translateX: b[0] - size / 2 }, { translateY: b[1] - size / 2 },
        { rotate: `${-Math.atan2(r[0] - b[0], r[1] - b[1])}rad` },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="-17 -17 34 34">
        <Metal id="buckle" />
        <Path d="M-11 1 H11 V10 A6 6 0 0 1 5 16 H-5 A6 6 0 0 1 -11 10 Z" fill="url(#buckle)" stroke="#00000033" strokeWidth={0.6} />
        <Rect x={-15} y={-14} width={30} height={17} rx={3} fill="url(#buckle)" stroke="#00000033" strokeWidth={0.6} />
        <Path d="M-10 -8 H10 M-5 8 H5" stroke="#28241E" strokeOpacity={0.55} strokeWidth={2.4} />
        <Path d="M-13 -12.5 H13" stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={0.8} />
      </Svg>
    </Animated.View>
  );
}

function Ring({ pose, radius }) {
  const size = radius * 3;
  const style = useAnimatedStyle(() => {
    const r = pose.value.points[RING];
    return { transform: [{ translateX: r[0] - size / 2 }, { translateY: r[1] + radius * 0.8 - size / 2 }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="-15 -15 30 30">
        <Metal id="ring" />
        <Circle r={10} fill="none" stroke="url(#ring)" strokeWidth={3.8} />
      </Svg>
    </Animated.View>
  );
}

function Side({ pose, m, back, children }) {
  const theme = useTheme();
  const turned = back ? Math.PI : 0;
  const style = useAnimatedStyle(() => {
    const angle = pose.value.angle + turned;
    return { opacity: Math.cos(angle) >= 0 ? 1 : 0, transform: [{ perspective: PERSPECTIVE }, { rotateY: `${angle}rad` }] };
  });
  // Darker as it turns away, with a light that slides across.
  const dim = useAnimatedStyle(() => ({ opacity: (1 - Math.abs(Math.cos(pose.value.angle))) * 0.5 }));
  const shine = useAnimatedStyle(() => ({
    transform: [{ translateX: (Math.sin(pose.value.angle + turned) * 1.4 + pose.value.swing * 1.8 - 0.35) * m.width }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.large, overflow: 'hidden' }, style]}>
      <View style={{ width: CARD_WIDTH, height: CARD_WIDTH * 1.5, transformOrigin: '0% 0%', transform: [{ scale: m.width / CARD_WIDTH }] }}>
        {children}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute', top: m.width * 0.05, left: m.width * 0.4, width: m.width * 0.2, height: m.width * 0.036,
          borderRadius: 10, backgroundColor: '#00000059',
        }}
      />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: m.width, height: m.height }, shine]}>
        <Svg width={m.width} height={m.height}>
          <Defs>
            <LinearGradient id={back ? 'shine-back' : 'shine-front'} x1="0.2" y1="0" x2="0.8" y2="0.25">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.22} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={m.width} height={m.height} fill={`url(#${back ? 'shine-back' : 'shine-front'})`} />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, dim]} />
    </Animated.View>
  );
}

function Hanging({ space, front, back, text, label, accessibilityLabel }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const m = useMemo(() => measure(space, Math.min(CARD_WIDTH, space - 48)), [space]);

  const pose = useSharedValue(poseOf(hang(m), 0));
  const drag = useSharedValue({ on: false, x: 0, y: 0 });
  const side = useSharedValue(0); // the side to show: 0 is the front, pi the back
  const sim = useSharedValue(null);

  const loop = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (!sim.value) {
      const points = hang(m);
      // Starts in mid swing, as if someone just let go of it.
      points[CARD][0] += m.width * 0.55;
      points[CARD][2] = points[CARD][0] - 2;
      sim.value = { points, angle: side.value, speed: 5, side: side.value, held: null, time: 0, left: 0 };
    }
    const s = sim.value;
    s.side = side.value;
    s.left += Math.min(0.05, (timeSincePreviousFrame || 0) / 1000);
    while (s.left >= STEP) {
      s.left -= STEP;
      step(s, m, drag.value);
    }
    pose.value = poseOf(s.points, s.angle);
  }, false);
  // Rests while another page is open.
  useEffect(() => { loop.setActive(focused && !still); }, [loop, focused, still]);

  const turn = () => {
    'worklet';
    side.value = side.value ? 0 : Math.PI;
    if (still) pose.value = { ...pose.value, angle: side.value };
  };
  const pan = usePanGesture({
    enabled: !still,
    activeOffsetX: [-8, 8], // sideways drags the card
    failOffsetY: [-14, 14], // up and down scroll the page
    onUpdate: (e) => {
      // Past this the straps are tight, so the card follows more and more slowly.
      const far = Math.sqrt(e.translationX ** 2 + e.translationY ** 2) || 1;
      const reach = m.width * 0.4;
      const k = far <= reach ? 1 : (reach + (far - reach) * 0.25) / far;
      drag.value = { on: true, x: e.translationX * k, y: e.translationY * k };
    },
    onFinalize: () => { drag.value = { on: false, x: 0, y: 0 }; },
  });
  const tap = useTapGesture({ maxDuration: 300, onActivate: () => { turn(); } });
  const gesture = useCompetingGestures(pan, tap);

  const card = useAnimatedStyle(() => {
    const r = pose.value.points[RING];
    return {
      transform: [{ translateX: r[0] - m.width / 2 }, { translateY: r[1] + m.ring }, { rotate: `${-pose.value.swing}rad` }],
    };
  });
  const shadow = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.03, Math.abs(Math.cos(pose.value.angle)) * 0.94) }] }));

  const strap = useMemo(() => {
    const colors = { width: m.strap, color: theme.hero, ink: theme.heroFill };
    const print = <Print length={m.link * LINKS} text={text} label={label} {...colors} />;
    return [LEFT_IDS, RIGHT_IDS].flatMap((ids, n) => ids.slice(1).map((to, i) => (
      <Piece key={`${n}-${to}-${i}`} pose={pose} from={ids[i]} to={to} index={i} length={m.link} width={m.strap} print={print} />
    )));
  }, [m, theme, text, label, pose]);

  const slot = m.spread * 2 + m.strap * 1.5;
  return (
    <View style={{ height: m.total + 34 }}>
      {/* Hides the straps above the slot they come out of. Tall, so they still show when pulled down. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 4, height: m.total * 2, overflow: 'hidden' }}>
        {strap}
        <Piece
          pose={pose} from={BUCKLE} to={RING} index={0} length={m.low} width={m.strap * 0.8}
          print={<Rect width={m.low} height={m.strap} fill={theme.hero} />}
        />
        <Buckle pose={pose} strap={m.strap} />
        <Ring pose={pose} radius={m.ring} />
      </View>
      <View style={{ position: 'absolute', top: 0, left: m.middle - slot / 2, width: slot, height: 7, borderRadius: 4, backgroundColor: theme.border }} />

      <GestureDetector gesture={gesture}>
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onAccessibilityTap={turn}
          style={[{ position: 'absolute', left: 0, top: 4, width: m.width, height: m.faceTop + m.height, transformOrigin: '50% 0%' }, card]}
        >
          <View style={{ position: 'absolute', left: 0, right: 0, top: m.faceTop, height: m.height }}>
            <Animated.View
              // Smaller than the card, so it never shows from behind while the card turns.
              style={[{
                position: 'absolute', left: 14, right: 14, top: 34, bottom: 20, borderRadius: theme.radius.large,
                backgroundColor: theme.hero, boxShadow: `0px 18px 30px 4px ${theme.isDark ? '#000000A6' : `${theme.hero}66`}`,
              }, shadow]}
            />
            <Side pose={pose} m={m} back>{back}</Side>
            <Side pose={pose} m={m}>{front}</Side>
          </View>
          {/* The clip that hooks the ring and holds the card. */}
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: m.width * 0.4625 }}>
            <Svg width={m.width * 0.075} height={m.clip + m.width * 0.05} viewBox="0 0 20 40" preserveAspectRatio="none">
              <Metal id="clip" />
              <Rect x={0.5} y={0.5} width={19} height={39} rx={5} fill="url(#clip)" stroke="#00000040" />
            </Svg>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function Lanyard(props) {
  const [space, setSpace] = useState(0);
  return (
    <View onLayout={(e) => setSpace(Math.round(e.nativeEvent.layout.width))}>
      {space > 0 && <Hanging key={space} space={space} {...props} />}
    </View>
  );
}
