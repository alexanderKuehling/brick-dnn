const lum = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const cr = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
export const mix = (a, b, t) =>
  '#' +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0'))
    .join('');

export const L = { bg: '#faf8f4', surface: '#ffffff', sunk: '#f3f0e9', hover: '#f5f2ec', line: '#e9e5dc', lineStrong: '#d5d0c4', text: '#1c1b2e', text2: '#45435a', muted: '#64617a', accent: '#3d36db', accentHover: '#2f29c2', accentInk: '#2f29c2', accentSoft: '#eeedff', ok: '#1c7447', okSoft: '#e4f3ea', warn: '#8f5400', warnSoft: '#faefd8', danger: '#b3261e', dangerSoft: '#fbe9e6', info: '#1b5e9e', infoSoft: '#e6f0fa' };
export const D = { bg: '#111119', surface: '#191923', raised: '#20202d', sunk: '#0c0c13', hover: '#222230', line: '#2a2a39', lineStrong: '#3b3b4e', text: '#eeedf6', text2: '#c9c7d9', muted: '#a19fb5', accent: '#5750e6', accentHover: '#6a63f0', accentInk: '#a9a4f7', accentSoft: '#23223f', ok: '#5fcf95', okSoft: '#16291f', warn: '#f0b95a', warnSoft: '#2c2413', danger: '#ff8e85', dangerSoft: '#331a19', info: '#7db8f2', infoSoft: '#15243a', ring: '#a9a4f7' };

const rows = (T, name) => {
  console.log('\n' + name);
  const p = (label, fg, bg) => console.log(`  ${label.padEnd(34)} ${cr(fg, bg).toFixed(2)}`);
  for (const bg of ['bg', 'surface', 'sunk', 'hover', ...(T.raised ? ['raised'] : [])]) {
    p(`text on ${bg}`, T.text, T[bg]);
    p(`text2 on ${bg}`, T.text2, T[bg]);
    p(`muted on ${bg}`, T.muted, T[bg]);
    p(`accentInk on ${bg}`, T.accentInk, T[bg]);
  }
  p('white on accent', '#ffffff', T.accent);
  p('white on accentHover', '#ffffff', T.accentHover);
  p('accentInk on accentSoft', T.accentInk, T.accentSoft);
  p('muted on accentSoft', T.muted, T.accentSoft);
  for (const s of ['ok', 'warn', 'danger', 'info']) {
    p(`${s} on ${s}Soft`, T[s], T[s + 'Soft']);
    p(`${s} on surface`, T[s], T.surface);
    p(`${s} on bg`, T[s], T.bg);
    p(`${s} on sunk`, T[s], T.sunk);
    p(`text on ${s}Soft`, T.text, T[s + 'Soft']);
  }
  p('lineStrong vs surface', T.lineStrong, T.surface);
  p('lineStrong vs bg', T.lineStrong, T.bg);
  p('ring vs surface', T.ring || T.accent, T.surface);
  p('ring vs bg', T.ring || T.accent, T.bg);
  p('ring vs sunk', T.ring || T.accent, T.sunk);
};
if ((process.argv[1] || '').endsWith('contrast.mjs')) {
  rows(L, 'LIGHT');
  rows(D, 'DARK');
  console.log('\nwhite on danger light', cr('#ffffff', '#b3261e').toFixed(2), '| white on #c9382f', cr('#ffffff', '#c9382f').toFixed(2));
  console.log('current dimmed #555c63 on paper', cr('#555c63', '#faf8f4').toFixed(2));
  const ink = { red: '#ad2424', pink: '#a61e4d', grape: '#862e9c', violet: '#5939b8', indigo: '#3249b7', blue: '#165a9a', cyan: '#0a697a', teal: '#077050', green: '#237133', lime: '#48730a', yellow: '#a15300', orange: '#a9380c' };
  for (const [n, c] of Object.entries(ink)) console.log('LIGHT_INK', n.padEnd(7), 'on bg', cr(c, '#faf8f4').toFixed(2), 'on sunk', cr(c, '#f3f0e9').toFixed(2));
  // field border: needs 3:1 against surface for WCAG 1.4.11?
  for (const c of ['#d5d0c4', '#b9b3a6', '#a8a294', '#8f8a80', '#8c8798']) console.log('border', c, 'on surface', cr(c, '#ffffff').toFixed(2), 'on bg', cr(c, '#faf8f4').toFixed(2));
  for (const c of ['#3b3b4e', '#55556b', '#6b6b84', '#77778f']) console.log('border dark', c, 'on surface', cr(c, '#191923').toFixed(2), 'on bg', cr(c, '#111119').toFixed(2));
}
