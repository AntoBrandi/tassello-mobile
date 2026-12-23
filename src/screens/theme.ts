// The colours of Tassello's page (src/client/styles.css there), dark and light.

import { useColorScheme } from 'react-native';

const dark = {
  bg: '#0d1016',
  surface: '#151a22',
  surface2: '#1b212b',
  border: '#29313e',
  text: '#e6e9ef',
  muted: '#8b95a7',
  accent: '#4f8cff',
  onAccent: '#0b1220',
  good: '#2fbf71',
  attention: '#f0a020',
  bad: '#f05252',
};

export type Theme = typeof dark;

// The states' colours are darker here: they are text on white
const light: Theme = {
  bg: '#eef1f5',
  surface: '#ffffff',
  surface2: '#f4f6f9',
  border: '#dce1e8',
  text: '#172030',
  muted: '#5d6879',
  accent: '#2f6fed',
  onAccent: '#ffffff',
  good: '#177a45',
  attention: '#8f5a00',
  bad: '#c62f2f',
};

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark;
}
