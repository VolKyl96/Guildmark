export const FUSE_SENTINEL: string;

export interface GuildmarkFusePolicy {
  readonly runAsNode: boolean;
  readonly enableCookieEncryption: boolean;
  readonly enableNodeOptionsEnvironmentVariable: boolean;
  readonly enableNodeCliInspectArguments: boolean;
  readonly enableEmbeddedAsarIntegrityValidation: boolean;
  readonly onlyLoadAppFromAsar: boolean;
}

export const FUSE_WIRE_INDICES: Readonly<Record<keyof GuildmarkFusePolicy, number>>;
export const GUILDMARK_FUSES: GuildmarkFusePolicy;

export function readFuseWire(binaryBuffer: Buffer): GuildmarkFusePolicy;
export function applyFuseWire(binaryBuffer: Buffer, policy?: GuildmarkFusePolicy): Buffer;
export default function afterPack(context: {
  readonly appOutDir: string;
  readonly electronPlatformName: string;
  readonly packager?: { readonly appInfo?: { readonly productFilename?: string } };
}): Promise<void>;
