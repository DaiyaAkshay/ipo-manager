// Loaded with `electron -r` before the app's own code (see run.cjs). Keeps the
// run away from real data: temp folders, an in-memory credential store, a fake
// bank page, recorded (not shown) notifications, a window off the screen.
//
// The credential store matters most: the field key and the Gmail token sit in
// Windows Credential Manager under one fixed name, whatever the data folder is.
const Module = require('node:module');
const path = require('node:path');
const Events = require('node:events');
const real = require('electron');
const { app } = real;
const root = process.env.IPO_E2E_ROOT;
if (!root) throw new Error('IPO_E2E_ROOT is not set: start this through run.cjs');
app.setPath('userData', path.join(root, 'userData'));
app.setPath('downloads', path.join(root, 'downloads'));
for (const s of ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const probe = globalThis.__probe = { notifications: [], flash: [], contexts: [], leaks: [], db: null };

const keys = new Map();
const id = (s, a) => `${s}|${a}`;
const keytar = {
  getPassword: async (s, a) => keys.get(id(s, a)) ?? null,
  setPassword: async (s, a, v) => { keys.set(id(s, a), v); },
  deletePassword: async (s, a) => keys.delete(id(s, a)),
  findPassword: async () => null,
  findCredentials: async () => [],
};
class FakeNotification extends Events {
  constructor(o) { super(); this.o = o; }
  static isSupported() { return true; }
  show() { probe.notifications.push({ title: this.o.title, body: this.o.body, silent: this.o.silent }); }
  close() {}
}
const shell = new Proxy(real.shell, { get: (t, k) => (/^open|^show/.test(String(k)) ? async () => '' : t[k]) });
const electron = new Proxy(real, { get: (t, k) => (k === 'Notification' ? FakeNotification : k === 'shell' ? shell : t[k]) });

app.on('browser-window-created', (_e, w) => {
  w.show = () => { w.setSkipTaskbar(true); w.setPosition(-6000, 40); w.showInactive(); };
  w.focus = () => {};
  w.flashFrame = on => { probe.flash.push(on); };
});

const ICICI = `<!doctype html><meta charset=utf-8><title>Fake bank</title><body>
<div id=a><h1>Sign in</h1><label>User ID <input id="user-id"></label> <label>Password <input id="password" type="password"></label>
<button onclick="document.getElementById('a').remove();document.getElementById('b').hidden=false">Login</button></div>
<div id=b hidden><h1>Enter OTP</h1><input id="otp" name="otp" maxlength="6"><button id=go onclick="document.getElementById('b').remove();document.getElementById('c').hidden=false">Submit</button></div>
<div id=c hidden><p>Last login 22 Dec</p><h2>Account Summary</h2><p>Available Balance ₹ 1,23,456.78</p><a href="#">Logout</a></div>`;

const load = Module._load;
const seen = new Map();
Module._load = function (request, ...rest) {
  if (request === 'electron') return electron;
  if (request === 'keytar') return keytar;
  if (seen.has(request)) return seen.get(request);
  const m = load.call(this, request, ...rest);
  if (request === 'better-sqlite3-multiple-ciphers') {
    const Db = function (...a) { const d = new m(...a); if (/vault\.db$/.test(String(a[0]))) probe.db = d; return d; };
    Db.prototype = m.prototype; Db.SqliteError = m.SqliteError;
    seen.set(request, Db);
    return Db;
  }
  if (request === 'playwright') {
    const launch = m.chromium.launchPersistentContext.bind(m.chromium);
    m.chromium.launchPersistentContext = async (dir, opts) => {
      if (!path.resolve(dir).startsWith(path.resolve(root))) throw new Error('browser profile outside the test folder: ' + dir);
      const ctx = await launch(dir, { ...opts, headless: true });
      probe.contexts.push(ctx);
      await ctx.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith('https://retailnetbanking.icici.bank.in/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: ICICI });
        probe.leaks.push(u);
        return route.abort();
      });
      return ctx;
    };
    seen.set(request, m);
  }
  return m;
};
