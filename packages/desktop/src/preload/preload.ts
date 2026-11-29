import { contextBridge } from "electron";
import { GUILDMARK_VERSION } from "@guildmark/core";

contextBridge.exposeInMainWorld("guildmarkDesktop", {
  version: GUILDMARK_VERSION,
});
