const { contextBridge } = require("electron");

// Expose a minimal API to the renderer
contextBridge.exposeInMainWorld("toonsworld", {
  platform: "desktop",
  version: "1.0.0",
  isDesktop: true,
});
