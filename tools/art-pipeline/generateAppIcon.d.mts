export const ICON_SIZES: readonly number[];

export function encodeRgbaPng(width: number, height: number, rgba: Buffer): Buffer;
export function encodePngIco(frames: readonly { readonly size: number; readonly png: Buffer }[]): Buffer;
export function renderHeraldicIconRgba(size: number): Buffer;
export function writeDesktopAppIcons(buildDir: string): Promise<{
  readonly pngPath: string;
  readonly icoPath: string;
  readonly sizes: readonly number[];
}>;
