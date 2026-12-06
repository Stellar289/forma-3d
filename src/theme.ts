// Forma design tokens.
// Dark, near-black surfaces (Steam-store reference), one hot ember accent with a red glow,
// big confident display type (League landing reference) and huge faint backdrop words
// behind the 3D object (the "imagine." sculpture reference).

export const C = {
  bg: '#0C0C10',
  bg2: '#111117',
  card: '#17171E',
  card2: '#1E1E27',
  line: 'rgba(255,255,255,0.08)',
  line2: 'rgba(255,255,255,0.14)',
  text: '#F4F2EF',
  sub: '#A7A5AE',
  mute: '#6E6C77',
  accent: '#FF6A2B',
  accent2: '#FF3D3D',
  accentSoft: 'rgba(255,106,43,0.14)',
  cyan: '#3DD6FF',
  violet: '#8B5CFF',
  green: '#3BD68A',
  danger: '#FF5470',
  meshy: '#C8F169',
  tripo: '#7C8CFF',
};

export const F = {
  display: 'Unbounded_700Bold',
  displayHeavy: 'Unbounded_800ExtraBold',
  light: 'Outfit_300Light',
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',
  semi: 'Outfit_600SemiBold',
  bold: 'Outfit_700Bold',
};

export const R = { sm: 12, md: 18, lg: 24, xl: 32, pill: 999 };

export const ember = ['#FF8A3D', '#FF5A2B', '#F2283C'] as const;
export const night = ['#1B1B24', '#0C0C10'] as const;
