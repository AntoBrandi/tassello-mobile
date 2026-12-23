// What a robot's code gets from require('react-native'): what draws and what is
// touched. The rest needs modules the engine does not have (RobotEngine.kt), and
// would end it when first used: Image and Linking among them.

import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  FlatList,
  I18nManager,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  processColor,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import Circle from 'react-native-svg/src/elements/Circle';
import ClipPath from 'react-native-svg/src/elements/ClipPath';
import Defs from 'react-native-svg/src/elements/Defs';
import Ellipse from 'react-native-svg/src/elements/Ellipse';
import G from 'react-native-svg/src/elements/G';
import Line from 'react-native-svg/src/elements/Line';
import LinearGradient from 'react-native-svg/src/elements/LinearGradient';
import Mask from 'react-native-svg/src/elements/Mask';
import Path from 'react-native-svg/src/elements/Path';
import Pattern from 'react-native-svg/src/elements/Pattern';
import Polygon from 'react-native-svg/src/elements/Polygon';
import Polyline from 'react-native-svg/src/elements/Polyline';
import RadialGradient from 'react-native-svg/src/elements/RadialGradient';
import Rect from 'react-native-svg/src/elements/Rect';
import Stop from 'react-native-svg/src/elements/Stop';
import Svg from 'react-native-svg/src/elements/Svg';
import SvgSymbol from 'react-native-svg/src/elements/Symbol';
import SvgText from 'react-native-svg/src/elements/Text';
import TextPath from 'react-native-svg/src/elements/TextPath';
import TSpan from 'react-native-svg/src/elements/TSpan';
import Use from 'react-native-svg/src/elements/Use';

import { parts } from './run';

export const reactNative = parts('react-native', {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  FlatList,
  I18nManager,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  processColor,
  useColorScheme,
  useWindowDimensions,
});

// Of react-native-svg: what it draws, each from its own file. Its index has its
// images too, whose module the engine does not have.
export const shapes = parts('react-native-svg', {
  Svg,
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Mask,
  Path,
  Pattern,
  Polygon,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
  Symbol: SvgSymbol,
  TSpan,
  Text: SvgText,
  TextPath,
  Use,
});
