// Every colour in the app comes from this file.
//
// The super admin picks one of the LOOKS at the bottom for the whole college.
// TO ADD A LOOK: add it to LOOKS here and its name to backend/services/look.js.
//
//   lagoon    deep teal, calm               plum      rich purple, lively
//   indigo    classic blue                  jade      fresh green
//   ember     warm orange on sand           rosePine  soft dawn colours
//   latte     soft violet, pastel greys     midnight  dark mode
//   nord      icy blue-grey                 everforest  mossy green on cream
//   gruvbox   retro teal on warm paper      dracula     dark, purple and pink
//   tokyo     dark navy, neon blue          kanagawa    dark ink, wave blue
//
// Sources: Radix Colors (lagoon, plum, indigo, jade, ember, midnight), Rosé Pine Dawn, Catppuccin Latte,
// Nord, Everforest Light, Gruvbox Light, Dracula, Tokyo Night, Kanagawa Wave (their official palettes).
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
  nord: {
    ...LIGHT_STATUS,
    bg: '#ECEFF4', surface: '#FFFFFF', sunken: '#E5E9F0', border: '#D8DEE9',
    text: '#2E3440', muted: '#4C566A',
    primary: '#456A96', onPrimary: '#FFFFFF', primarySoft: '#D5E3EF', onPrimarySoft: '#2E3440',
    hero: '#3B4252', onHero: '#ECEFF4', onHeroMuted: '#D8DEE9', heroTrack: '#5A657C', heroFill: '#88C0D0',
  },
  everforest: {
    ...LIGHT_STATUS,
    bg: '#FDF6E3', surface: '#FFFBEF', sunken: '#EFEBD4', border: '#E0DCC7',
    text: '#3A474E', muted: '#55636B',
    primary: '#5B6B00', onPrimary: '#FFFFFF', primarySoft: '#EAEDC8', onPrimarySoft: '#374100',
    hero: '#2D353B', onHero: '#FDF6E3', onHeroMuted: '#D3C6AA', heroTrack: '#4F585E', heroFill: '#A7C080',
  },
  gruvbox: {
    present: '#5B570A', presentSoft: '#E6E4AE',
    absent: '#9D0006', absentSoft: '#F6D3BE',
    partial: '#7E4A00', partialSoft: '#F8DF9C',
    bg: '#FBF1C7', surface: '#FFF9E0', sunken: '#F2E5BC', border: '#D5C4A1',
    text: '#3C3836', muted: '#5F554E',
    primary: '#076678', onPrimary: '#FFFFFF', primarySoft: '#D9E3C8', onPrimarySoft: '#04404B',
    hero: '#3C3836', onHero: '#FBF1C7', onHeroMuted: '#EBDBB2', heroTrack: '#665C54', heroFill: '#FABD2F',
  },
  dracula: {
    isDark: true,
    bg: '#21222C', surface: '#282A36', sunken: '#343746', border: '#44475A',
    text: '#F8F8F2', muted: '#B6BEDC',
    primary: '#BD93F9', onPrimary: '#21222C', primarySoft: '#44386A', onPrimarySoft: '#F8F8F2',
    hero: '#44475A', onHero: '#F8F8F2', onHeroMuted: '#DDDFEA', heroTrack: '#5A6998', heroFill: '#FF79C6',
    present: '#50FA7B', presentSoft: '#1F4A33',
    absent: '#FF9A9A', absentSoft: '#5A2A35',
    partial: '#FFB86C', partialSoft: '#54402E',
  },
  tokyo: {
    isDark: true,
    bg: '#16161E', surface: '#1A1B26', sunken: '#292E42', border: '#3B4261',
    text: '#C0CAF5', muted: '#A9B1D6',
    primary: '#7AA2F7', onPrimary: '#16161E', primarySoft: '#283457', onPrimarySoft: '#D5DCFA',
    hero: '#2B3A6B', onHero: '#FFFFFF', onHeroMuted: '#C0CAF5', heroTrack: '#4A61A8', heroFill: '#BB9AF7',
    present: '#9ECE6A', presentSoft: '#263A26',
    absent: '#F7768E', absentSoft: '#37222C',
    partial: '#E0AF68', partialSoft: '#3D3224',
  },
  kanagawa: {
    isDark: true,
    bg: '#1F1F28', surface: '#2A2A37', sunken: '#363646', border: '#54546D',
    text: '#DCD7BA', muted: '#C8C093',
    primary: '#7E9CD8', onPrimary: '#16161D', primarySoft: '#223249', onPrimarySoft: '#DCD7BA',
    hero: '#2D4F67', onHero: '#FFFFFF', onHeroMuted: '#DCD7BA', heroTrack: '#4F7690', heroFill: '#E6C384',
    present: '#98BB6C', presentSoft: '#2B3328',
    absent: '#FF9A9C', absentSoft: '#43242B',
    partial: '#E6C384', partialSoft: '#49443C',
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

const {
  lagoon, plum, indigo, jade, ember, rosePine, latte, midnight, nord, everforest, gruvbox, dracula, tokyo, kanagawa,
} = THEMES;

// `admin` is for HODs and the super admin.
export const LOOKS = {
  classic: look('Classic', 'A colour for each role', [plum, lagoon, indigo], 'round'),
  crisp: look('Crisp', 'Blue, with square corners', [indigo, indigo, indigo], 'square'),
  fresh: look('Fresh', 'Greens, with soft shadows', [jade, lagoon, jade], 'round', true),
  warm: look('Warm', 'Orange on sand', [ember, ember, ember], 'round'),
  soft: look('Soft', 'Pastels and very round corners', [latte, rosePine, latte], 'pillow', true),
  night: look('Night', 'Dark, easy on the eyes', [midnight, midnight, midnight], 'round'),
  nord: look('Nord', 'Icy blue and grey', [nord, nord, nord], 'round', true),
  forest: look('Everforest', 'Mossy green on cream', [everforest, everforest, everforest], 'pillow'),
  retro: look('Gruvbox', 'Retro, on warm paper', [gruvbox, gruvbox, gruvbox], 'square'),
  dracula: look('Dracula', 'Dark, purple and pink', [dracula, dracula, dracula], 'round'),
  tokyo: look('Tokyo Night', 'Dark navy with neon blue', [tokyo, tokyo, tokyo], 'round'),
  wave: look('Kanagawa', 'Dark ink and wave blue', [kanagawa, kanagawa, kanagawa], 'square'),
};
export const DEFAULT_LOOK = 'classic';
