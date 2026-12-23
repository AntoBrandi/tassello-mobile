// What the app's JavaScript engine (Hermes) has, and React Native's types leave
// out.

declare class TextEncoder {
  encode(text: string): Uint8Array;
}
