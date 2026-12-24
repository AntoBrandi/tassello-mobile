// Skia as the app gives it to a robot's code, drawing on this computer (its
// WebAssembly build), and what a view of it shows

import * as React from 'react';

const web = '@shopify/react-native-skia/lib/commonjs/skia';

// A view: its latest picture is its prop
export function SkiaPictureView(props: Record<string, unknown>) {
  return React.createElement('SkiaPictureView', props);
}

let skia: any = null;

export async function loadSkia(): Promise<Record<string, unknown>> {
  if (!skia) {
    const canvasKit = await require('canvaskit-wasm/bin/full/canvaskit')();
    // Its modules look for it there
    Object.assign(globalThis, { CanvasKit: canvasKit });
    skia = { ...require(`${web}/types`), Skia: require(`${web}/web`).JsiSkApi(canvasKit), SkiaPictureView };
    // It finds none of the computer's: the one it has, monospace
    const { JsiSkTypeface } = require(`${web}/web/JsiSkTypeface`);
    const typeface = new JsiSkTypeface(canvasKit, canvasKit.Typeface.GetDefault());
    skia.Skia.FontMgr.System = () => ({ matchFamilyStyle: () => typeface });
  }
  return skia;
}

export interface Shot {
  // As #rrggbb, where in the view
  at(x: number, y: number): string;
  png: Uint8Array;
}

export function shoot(picture: unknown, width: number, height: number): Shot {
  const surface = skia.Skia.Surface.MakeOffscreen(width, height);
  surface.getCanvas().drawPicture(picture);
  const image = surface.makeImageSnapshot();
  const pixels: Uint8Array = image.readPixels();
  return {
    at: (x, y) => `#${Buffer.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 3)).toString('hex')}`,
    png: image.encodeToBytes(),
  };
}
