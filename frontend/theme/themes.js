// Every colour in the app comes from this file.
//
// The super admin picks one of the LOOKS at the bottom for the whole college.
// TO ADD A LOOK: add it to LOOKS here and its name to backend/services/look.js.
//
//   lagoon    deep teal, calm               plum      rich purple, lively
//   indigo    classic blue                  jade      fresh green
//   ember     warm orange on sand           rosePine  soft dawn colours
//   latte     soft violet, pastel greys     midnight  dark mode
//
// Sources: Radix Colors (lagoon, plum, indigo, jade, ember, midnight), Rosé Pine Dawn, Catppuccin Latte.
// Some values are darkened so that text stays readable (4.5:1 or better).

const LIGHT_STATUS = {
  present: '#1B7257', presentSoft: '#D6F1E3',
  absent: '#BF2329', absentSoft: '#FFDBDC',
  partial: '#8F5200', partialSoft: '#FFEE9C',
};

export const THEMES = {
  lagoon: {
    ...LIGHT_STATUS,
    bg: '#F7F9F8', surface: '#FFFFFF', sunken: '#E9EEEC', border: '#D7DAD9',
    text: '#1A211E', muted: '#5A605E',
    primary: '#00786A', onPrimary: '#FFFFFF', primarySoft: '#D5F4EE', onPrimarySoft: '#0D3D38',
    hero: '#0D3D38', onHero: '#FFFFFF', onHeroMuted: '#B8EAE0', heroTrack: '#2A5E57', heroFill: '#83CDC1',
  },
  plum: {
    ...LIGHT_STATUS,
    bg: '#FAF9FB', surface: '#FFFFFF', sunken: '#EFEBF0', border: '#DBD8E0',
    text: '#211F26', muted: '#625F69',
    primary: '#953EA3', onPrimary: '#FFFFFF', primarySoft: '#F7DEF8', onPrimarySoft: '#53195D',
    hero: '#53195D', onHero: '#FFFFFF', onHeroMuted: '#F2D1F3', heroTrack: '#7A3F84', heroFill: '#E9C2EC',
  },
  indigo: {
    ...LIGHT_STATUS,
    bg: '#F9F9FB', surface: '#FFFFFF', sunken: '#ECEDF1', border: '#D9D9E0',
    text: '#1C2024', muted: '#5B5F67',
    primary: '#3A5BC7', onPrimary: '#FFFFFF', primarySoft: '#E1E9FF', onPrimarySoft: '#1F2D5C',
    hero: '#1F2D5C', onHero: '#FFFFFF', onHeroMuted: '#D2DEFF', heroTrack: '#43528A', heroFill: '#ABBDF9',
  },
  jade: {
    ...LIGHT_STATUS,
    bg: '#F7F9F8', surface: '#FFFFFF', sunken: '#E9EDEB', border: '#D7DAD9',
    text: '#1A211E', muted: '#5A605E',
    primary: '#1D7A5F', onPrimary: '#FFFFFF', primarySoft: '#D6F1E3', onPrimarySoft: '#1D3B31',
    hero: '#1D3B31', onHero: '#FFFFFF', onHeroMuted: '#C3E9D7', heroTrack: '#3B5E52', heroFill: '#8BCEB6',
  },
  ember: {
    ...LIGHT_STATUS,
    bg: '#F9F9F8', surface: '#FFFFFF', sunken: '#EEEDEB', border: '#DAD9D6',
    text: '#21201C', muted: '#5F5F5A',
    primary: '#B84600', onPrimary: '#FFFFFF', primarySoft: '#FFDFB5', onPrimarySoft: '#582D1D',
    hero: '#582D1D', onHero: '#FFFFFF', onHeroMuted: '#FFDFB5', heroTrack: '#7F5140', heroFill: '#FFC182',
  },
  rosePine: {
    ...LIGHT_STATUS,
    bg: '#FAF4ED', surface: '#FFFAF3', sunken: '#F2E9E1', border: '#DFDAD9',
    text: '#403B5C', muted: '#625E7B',
    primary: '#286983', onPrimary: '#FFFFFF', primarySoft: '#D9E7E9', onPrimarySoft: '#1B4759',
    hero: '#575279', onHero: '#FFFFFF', onHeroMuted: '#F2E9E1', heroTrack: '#7A7599', heroFill: '#EBBCBA',
  },
  latte: {
    ...LIGHT_STATUS,
    bg: '#EFF1F5', surface: '#FFFFFF', sunken: '#E2E5EB', border: '#CCD0DA',
    text: '#4C4F69', muted: '#575A72',
    primary: '#7C32E0', onPrimary: '#FFFFFF', primarySoft: '#E7DAFB', onPrimarySoft: '#4A1C8C',
    hero: '#4C4F69', onHero: '#FFFFFF', onHeroMuted: '#DCE0E8', heroTrack: '#6C6F85', heroFill: '#CBB2F7',
  },
  midnight: {
    isDark: true,
    bg: '#111113', surface: '#1B1D20', sunken: '#272A2D', border: '#363A3F',
    text: '#EDEEF0', muted: '#B0B4BA',
    primary: '#9B9EF0', onPrimary: '#14152B', primarySoft: '#2B2C5E', onPrimarySoft: '#DADCFF',
    hero: '#272962', onHero: '#FFFFFF', onHeroMuted: '#DADCFF', heroTrack: '#484BA0', heroFill: '#B8BAF8',
    present: '#8BCEB6', presentSoft: '#1D3B31',
    absent: '#F4A9AA', absentSoft: '#551F24',
    partial: '#F3D673', partialSoft: '#463510',
  },
};

// How round the corners are.
const CORNERS = {
  round: { small: 10, medium: 16, large: 24 },
  square: { small: 4, medium: 6, large: 10 },
  pillow: { small: 16, medium: 22, large: 32 },
};

// A theme is a set of colours plus `radius` and `card`, the style of every box on a page.
const make = (colors, corners, shadow) => ({
  ...colors,
  radius: CORNERS[corners],
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: shadow ? 'transparent' : colors.border,
    ...(shadow && { boxShadow: `0px 4px 16px ${colors.hero}1F` }),
  },
});

const look = (name, text, [student, teacher, admin], corners, shadow) => ({
  name, text, student: make(student, corners, shadow), teacher: make(teacher, corners, shadow), admin: make(admin, corners, shadow),
});

const { lagoon, plum, indigo, jade, ember, rosePine, latte, midnight } = THEMES;

// `admin` is for HODs and the super admin.
export const LOOKS = {
  classic: look('Classic', 'A colour for each role', [plum, lagoon, indigo], 'round'),
  crisp: look('Crisp', 'Blue, with square corners', [indigo, indigo, indigo], 'square'),
  fresh: look('Fresh', 'Greens, with soft shadows', [jade, lagoon, jade], 'round', true),
  warm: look('Warm', 'Orange on sand', [ember, ember, ember], 'round'),
  soft: look('Soft', 'Pastels and very round corners', [latte, rosePine, latte], 'pillow', true),
  night: look('Night', 'Dark, easy on the eyes', [midnight, midnight, midnight], 'round'),
};
export const DEFAULT_LOOK = 'classic';
