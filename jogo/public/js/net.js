// Cliente WebSocket com reconexão automática.

import { Emitter } from './util.js';

export class Net extends Emitter {
  constructor() {
    super();
    this.ws = null;
    this.connected = false;
    this.hello = null;
    this.retry = 0;
    this.manualClose = false;
  }

  connect(hello) {
    this.hello = hello;
    this.manualClose = false;
    this._open();
  }

  _open() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws;
    try { ws = new WebSocket(`${proto}//${location.host}/ws`); } catch { this._retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.retry = 0;
      this.send({ t: 'hello', ...this.hello });
      this.emit('open');
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m && typeof m.t === 'string') { this.emit(m.t, m); this.emit('msg', m); }
    };
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false;
      if (was) this.emit('close');
      if (!this.manualClose) this._retry();
    };
    ws.onerror = () => { /* o onclose cuida */ };
  }

  _retry() {
    this.retry++;
    const delay = Math.min(8000, 500 * this.retry);
    setTimeout(() => { if (!this.manualClose) this._open(); }, delay);
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.manualClose = true;
    if (this.ws) { try { this.ws.close(); } catch { /* ok */ } }
  }
}
