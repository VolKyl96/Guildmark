export const TOWN_ART_PLATES: readonly string[];

export interface WebpDimensions {
  readonly width: number;
  readonly height: number;
}

export interface VerifyTownArtOptions {
  readonly townIds?: readonly string[];
  readonly plates?: readonly string[];
  readonly expectedWidth?: number;
  readonly expectedHeight?: number;
}

export interface VerifyTownArtReport {
  readonly ok: boolean;
  readonly filesChecked: number;
  readonly missing: readonly string[];
  readonly invalid: readonly { readonly file: string; readonly reason: string }[];
}

export function parseWebpDimensions(input: Uint8Array | Buffer): WebpDimensions;
export function verifyTownArtAssets(
  assetsTownsDir: string,
  options?: VerifyTownArtOptions
): Promise<VerifyTownArtReport>;
