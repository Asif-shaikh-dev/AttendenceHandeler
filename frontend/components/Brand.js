// The Attendify logo, drawn from the lines in brandArt.js.
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { BODY, DOT, HEAD, LETTERS, MARK_BOX, MARK_STROKE, TICK, WORD } from './brandArt';

const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };

// `tick` is the colour of the tick, or a node to draw in its place.
export function Mark({ size, color, tick }) {
  return (
    <Svg width={size} height={size} viewBox={MARK_BOX}>
      <Circle {...HEAD} fill={color} />
      <Path d={BODY} stroke={color} strokeWidth={MARK_STROKE} {...LINE} />
      {typeof tick === 'string' ? <Path d={TICK.d} stroke={tick} strokeWidth={MARK_STROKE} {...LINE} /> : tick}
    </Svg>
  );
}

export const wordHeight = (width) => (width * WORD.height) / WORD.width;

// All the letters, or only `letters` (a list of positions).
export function Wordmark({ width, color, tick, letters, children }) {
  return (
    <Svg width={width} height={wordHeight(width)} viewBox={`0 0 ${WORD.width} ${WORD.height}`}>
      {LETTERS.map((letter, i) => (letters && !letters.includes(i) ? null : (
        <G key={letter.x} x={letter.x}><Path d={letter.d} stroke={color} strokeWidth={WORD.stroke} {...LINE} /></G>
      )))}
      {tick && <Path d={DOT.d} stroke={tick} strokeWidth={DOT.stroke} {...LINE} />}
      {children}
    </Svg>
  );
}

// Symbol and name side by side.
export function Logo({ height, color, tick }) {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Attendify" style={{ flexDirection: 'row', alignItems: 'center', gap: height * 0.22 }}>
      <Mark size={height} color={color} tick={tick} />
      <Wordmark width={height * 3} color={color} tick={tick} />
    </View>
  );
}
