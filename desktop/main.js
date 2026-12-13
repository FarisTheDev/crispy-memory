const { app, BrowserWindow, Menu, shell, session } = require("electron");
const path = require("path");

const APP_URL = "https://toonsworld.app";
const DEV_URL = process.env.TW_URL || APP_URL;

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 820,
    minWidth: 400,
    minHeight: 600,
    title: "ToonsWorld",
    icon: path.join(__dirname, "icon.png"),
    backgroundColor: "#070B18",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Hide the menu bar completely
  Menu.setApplicationMenu(null);

  // Load the app
  mainWindow.loadURL(DEV_URL);

  // Show window when ready
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Open external links in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(DEV_URL) && !url.startsWith(APP_URL)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  // Navigate external links in browser
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const appOrigins = [new URL(DEV_URL).origin, new URL(APP_URL).origin];
    const target = new URL(url).origin;
    if (!appOrigins.includes(target)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Handle window close
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Set user agent to include ToonsWorld Desktop identifier
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders["User-Agent"] =
      details.requestHeaders["User-Agent"] + " ToonsWorldDesktop/1.0";
    callback({ requestHeaders: details.requestHeaders });
  });
}

// Quit when all windows are closed
app.on("window-all-closed", () => {
  app.quit();
});

app.on("activate", () => {
  if (mainWindow === null) createWindow();
});

app.whenReady().then(createWindow);

// Handle certificate errors for self-signed certs in development
app.on("certificate-error", (event, webContents, url, error, cert, callback) => {
  if (url.startsWith("https://localhost")) {
    event.preventDefault();
    callback(true);
  } else {
    callback(false);
  }
});
