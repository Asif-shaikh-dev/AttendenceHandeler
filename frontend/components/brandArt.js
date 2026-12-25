// The Attendify logo and wordmark, as lines. Drawn by components/Brand.js; the icon files in
// assets/ are made from the same lines.
//
// The symbol is an A, a student with a hand up ("present!") and a tick, all at once.

export const MARK_BOX = '0 0 100 100';
export const MARK_STROKE = 15;
export const HEAD = { cx: 41, cy: 17.5, r: 11 };
export const BODY = 'M16 84 L41 42 L57 68';
export const TICK = { d: 'M36 71 L48 84 L86 34', length: 81 };

// Letters are 40 high (from y 40 to 80) and stand on the line y = 80.
export const WORD = { width: 408, height: 104, stroke: 10.5 };
export const LETTERS = [
  { x: 6, d: 'M40 60 A20 20 0 1 1 0 60 A20 20 0 1 1 40 60 M40 40 V80' }, // a
  { x: 64, d: 'M8 18 V66 Q8 80 22 80 M-3 40 H28' }, // t, its bar runs into the next one
  { x: 92, d: 'M8 18 V66 Q8 80 22 80 M-3 40 H23' }, // t
  { x: 129, d: 'M1 60 H40 A20 20 0 1 0 35 73' }, // e
  { x: 190, d: 'M0 80 V58 A18 18 0 0 1 36 58 V80 M0 58 V40' }, // n
  { x: 244, d: 'M40 60 A20 20 0 1 1 0 60 A20 20 0 1 1 40 60 M40 14 V80' }, // d
  { x: 304, d: 'M0 42 V80' }, // i
  { x: 319, d: 'M10 80 V32 Q10 14 26 16 M1 40 H25' }, // f
  { x: 365, d: 'M0 40 V58 A18 18 0 0 0 36 58 M36 40 V80 Q36 98 14 98' }, // y
];
// The dot of the i is a small tick.
export const DOT = { d: 'M297 21 L302.5 26.5 L313 14', length: 25, stroke: 7.5 };
