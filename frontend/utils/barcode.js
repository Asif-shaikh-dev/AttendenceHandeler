// Code 128 (set B), the common barcode that any scanner app can read.
// WIDTHS has the widths of the bars and gaps of each of the 106 symbols, 6 digits each.
const WIDTHS = (
  '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221'
  + '223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321'
  + '112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131'
  + '311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114'
  + '122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141'
  + '214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232'
).match(/.{6}/g);
const START_B = 104;
const STOP = '2331112';

// The bars of `text`: [{ x, width }], in units of the thinnest bar, and the full width.
export const barcode = (text) => {
  const codes = [...String(text)].map((ch) => ch.charCodeAt(0) - 32);
  const check = codes.reduce((sum, code, i) => sum + code * (i + 1), START_B) % 103;
  const widths = [START_B, ...codes, check].map((code) => WIDTHS[code]).join('') + STOP;
  const bars = [];
  let x = 0;
  [...widths].forEach((digit, i) => {
    if (i % 2 === 0) bars.push({ x, width: Number(digit) });
    x += Number(digit);
  });
  return { bars, width: x };
};
