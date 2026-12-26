import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';

export function Weather() {
  const [w, setW] = useState(null); const [key, setKey] = useState(''); const [city, setCity] = useState(''); const [st, setSt] = useState(''); const [msg, setMsg] = useState('');
  const load = useCallback(async () => { const r = await api('/api/weather-cfg'); if (r.ok) { setW(r); setCity(r.city || ''); setSt(r.state || ''); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!w) return <div className="muted">Loading…</div>;
  async function put(body, ok) { const r = await api('/api/weather-cfg', { method: 'PUT', body }); if (r.ok) { setW(r); setMsg(ok); } else setMsg(r.error || r.msg || 'Failed'); return r; }
  async function setLoc() {
    const g = await api('/api/weather-cfg/lookup', { method: 'POST', body: { city, state: st } });
    if (!g.ok) return setMsg(g.msg || g.error || 'No match');
    put({ location: { lat: g.lat, lon: g.lon, label: g.label, timezone: g.timezone } }, 'Location set to ' + g.label);
  }
  async function saveKey() { if (!key.trim()) return; await put({ airnowKey: key }, 'AirNow key saved'); setKey(''); }
  async function testKey() { const r = await api('/api/weather-cfg/test-airnow', { method: 'POST' }); setMsg(r.msg || (r.ok ? 'AirNow key works' : 'Test failed')); load(); }
  return (
    <section className="card">
      <h2>Weather and air quality</h2>
      <div className="note">{w.label ? 'Location: ' + w.label : 'Location comes from your agency address. Set one below to override it.'}</div>
      <div className="form-grid">
        <label>City<input className="f" value={city} onChange={(e) => setCity(e.target.value)} /></label>
        <label>State<input className="f" value={st} onChange={(e) => setSt(e.target.value)} /></label>
        <div style={{ alignSelf: 'end' }}><button className="ghost" onClick={setLoc}>Look up and set</button> {w.manual && <button className="ghost" onClick={() => put({ clearLocation: true }, 'Location cleared')}>Use agency address</button>}</div>
        <label>Units<select className="f" value={w.units} onChange={(e) => put({ units: e.target.value }, 'Units saved')}><option value="imperial">Imperial (°F, mph)</option><option value="metric">Metric (°C, km/h)</option></select></label>
        <label>Air quality source<select className="f" value={w.aqSource} onChange={(e) => put({ aqSource: e.target.value }, 'Source saved')}><option value="openmeteo">Open-Meteo (no key needed)</option><option value="airnow">AirNow (needs a key)</option></select></label>
        <label className="inl"><input type="checkbox" checked={!!w.alerts} onChange={(e) => put({ alerts: e.target.checked }, 'Alerts saved')} /> Show National Weather Service alerts</label>
      </div>
      {w.aqSource === 'airnow' && (
        <div className="link-form">
          <div className="muted small">AirNow API key {w.hasKey ? <b>saved ({w.keyHint})</b> : '(not saved)'}. It is stored on the server and never shown again.</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="f" style={{ maxWidth: 320 }} type="password" autoComplete="off" placeholder={w.hasKey ? 'Enter a new key to replace' : 'Paste key'} value={key} onChange={(e) => setKey(e.target.value)} /><button className="btn sm" onClick={saveKey}>Save key</button>{w.hasKey && <><button className="ghost" onClick={testKey}>Test</button><button className="ghost danger" onClick={() => put({ clearKey: true }, 'Key removed')}>Remove</button></>}</div>
          {w.aqMsg && <div className={w.aqOk ? 'ok' : 'muted'}>{w.aqMsg}</div>}
        </div>
      )}
      {msg && <div className="muted" style={{ marginTop: 8 }}>{msg}</div>}
    </section>
  );
}

export function Roads() {
  const [r, setR] = useState(null); const [code, setCode] = useState(''); const [key, setKey] = useState(''); const [endpoint, setEndpoint] = useState(''); const [msg, setMsg] = useState('');
  const load = useCallback(async (c) => { const d = await api('/api/road-api' + (c ? '?code=' + c : '')); if (d.ok) { setR(d); setCode(d.state || ''); setEndpoint(d.endpoint || ''); } }, []);
  useEffect(() => { load(''); }, [load]);
  if (!r) return <div className="muted">Loading…</div>;
  const upd = (d, ok) => { if (d.ok) { setR(d); setMsg(ok || d.msg || ''); } else setMsg(d.error || d.msg || 'Failed'); };
  async function pick(c) { if (!c) return; const d = await api('/api/road-api/state', { method: 'POST', body: { code: c } }); upd(d, 'State added'); if (d.ok) { setCode(c); setEndpoint(d.endpoint || ''); } }
  async function saveKey() { if (!key.trim()) return; upd(await api('/api/road-api', { method: 'PUT', body: { code, key } }), 'Key saved'); setKey(''); }
  async function saveEndpoint() { upd(await api('/api/road-api', { method: 'PUT', body: { code, endpoint } }), 'Endpoint saved'); }
  async function test() { upd(await api('/api/road-api/test', { method: 'POST', body: { code } })); }
  async function sync() { upd(await api('/api/road-api/sync', { method: 'POST', body: { code } })); }
  async function toggle(id) { const sel = r.selected.includes(id) ? r.selected.filter((x) => x !== id) : [...r.selected, id]; upd(await api('/api/road-api', { method: 'PUT', body: { code, selected: sel } }), 'Selection saved'); }
  async function rename(id, name) { upd(await api('/api/road-api', { method: 'PUT', body: { code, names: { ...r.names, [id]: name } } }), 'Name saved'); }
  async function drop() { if (!window.confirm('Remove this state and its saved key?')) return; const d = await api('/api/road-api/state?code=' + code, { method: 'DELETE' }); upd(d, 'Removed'); if (d.ok) setCode(''); }
  return (
    <section className="card">
      <h2>Roads and passes</h2>
      <p className="muted" style={{ marginTop: 0 }}>Live road conditions come from your state's traffic feed. Keys are stored on the server and never shown again.</p>
      <div className="form-grid">
        <label>State feed<select className="f" value={code} onChange={(e) => { setCode(e.target.value); load(e.target.value); }}><option value="">Choose…</option>{r.feeds.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}</select></label>
        {r.configured.length > 0 && <div className="muted small" style={{ alignSelf: 'end' }}>Configured: {r.configured.map((c) => c.name + (c.hasKey ? ' ✓' : '')).join(', ')}</div>}
      </div>
      {code && r.supported === false && <div className="note">{r.stateName || code} has no live feed yet. The dashboard links to the state's site instead.</div>}
      {code && r.supported && (
        <>
          <div className="link-form">
            <div className="muted small">{r.feed}. API key {r.hasKey ? <b>saved ({r.keyHint})</b> : '(not saved)'} {r.signup ? <a href={r.signup} target="_blank" rel="noreferrer">Get a key</a> : null}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="f" style={{ maxWidth: 320 }} type="password" autoComplete="off" placeholder={r.hasKey ? 'Enter a new key to replace' : 'Paste key'} value={key} onChange={(e) => setKey(e.target.value)} /><button className="btn sm" onClick={saveKey}>Save key</button>{r.hasKey && <button className="ghost danger" onClick={() => upd(api('/api/road-api', { method: 'PUT', body: { code, clearKey: true } }))}>Remove key</button>}</div>
            <label>Custom endpoint (optional, https only. Use {'{KEY}'} where the key goes)<input className="f" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} onBlur={() => endpoint !== r.endpoint && saveEndpoint()} /></label>
            <div style={{ display: 'flex', gap: 8 }}><button className="ghost" onClick={test} disabled={!r.hasKey}>Test and list roads</button><button className="ghost" onClick={sync} disabled={!r.hasKey}>Sync now</button><button className="ghost danger" onClick={drop}>Remove state</button></div>
            {r.lastMsg && <div className={r.lastOk ? 'ok' : 'muted'}>{r.lastMsg}</div>}
          </div>
          {r.candidates.length > 0 && (
            <div className="link-form"><div className="muted small">Choose the roads and passes to show on the dashboard ({r.selected.length} selected)</div>
              <div className="road-pick">{r.candidates.map((c) => (
                <label className="chk" key={c.id}><span><input type="checkbox" checked={r.selected.includes(c.id)} onChange={() => toggle(c.id)} /> {c.name}<small className="muted"> {c.status}</small></span><input className="f sm" style={{ width: 160 }} placeholder="Display name" defaultValue={r.names[c.id] || ''} onBlur={(e) => e.target.value !== (r.names[c.id] || '') && rename(c.id, e.target.value)} /></label>
              ))}</div></div>
          )}
        </>
      )}
      {msg && <div className="muted" style={{ marginTop: 8 }}>{msg}</div>}
    </section>
  );
}

export function RefreshNow() {
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState('');
  async function go(path, label) { setBusy(label); setMsg(''); const r = await api(path, { method: 'POST' }); setBusy(''); setMsg(label + ': ' + (r.msg || (r.ok === false ? 'failed' : 'done'))); }
  return (
    <section className="card">
      <h2>Refresh now</h2><p className="muted" style={{ marginTop: 0 }}>Feeds refresh on their own. Use these if something looks stale.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="ghost" disabled={!!busy} onClick={() => go('/api/refresh-weather', 'Weather')}>{busy === 'Weather' ? 'Working…' : 'Weather and air quality'}</button>
        <button className="ghost" disabled={!!busy} onClick={() => go('/api/refresh-nws', 'Weather alerts')}>{busy === 'Weather alerts' ? 'Working…' : 'Weather alerts'}</button>
        <button className="ghost" disabled={!!busy} onClick={() => go('/api/refresh-passes', 'Roads')}>{busy === 'Roads' ? 'Working…' : 'Roads and passes'}</button>
      </div>
      {msg && <div className="muted" style={{ marginTop: 8 }}>{msg}</div>}
    </section>
  );
}

const PASS_STATUS = ['CLEAR', 'CAUTION', 'CLOSED', 'FREEZE'];
export function ManualPasses() {
  const [list, setList] = useState(null); const [f, setF] = useState({ name: '', description: '', status: 'CLEAR' }); const [msg, setMsg] = useState('');
  const load = useCallback(async () => { const d = await api('/api/dashboard'); if (d.ok) setList(d.passes || []); }, []);
  useEffect(() => { load(); }, [load]);
  async function save() { if (!f.name.trim()) return setMsg('Give the road or pass a name'); const r = await api('/api/passes', { method: 'POST', body: f }); setMsg(r.ok ? 'Saved' : r.msg || 'Failed'); if (r.ok) { setF({ name: '', description: '', status: 'CLEAR' }); load(); } }
  async function del(name) { if (!window.confirm('Remove "' + name + '" from the dashboard?')) return; const r = await api('/api/passes?name=' + encodeURIComponent(name), { method: 'DELETE' }); setMsg(r.ok ? 'Removed' : r.msg || 'Failed'); load(); }
  return (
    <section className="card">
      <h2>Roads and passes by hand</h2><p className="muted" style={{ marginTop: 0 }}>Add a road or pass yourself, or change the status of one. A live feed may overwrite it on its next sync.</p>
      <div className="form-grid">
        <label>Name<input className="f" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Stevens Pass" /></label>
        <label>Status<select className="f" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{PASS_STATUS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label style={{ gridColumn: '1 / -1' }}>Note<input className="f" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Chains required" /></label>
      </div>
      <div style={{ marginTop: 8 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div>
      {list && list.length > 0 && <div style={{ marginTop: 12 }}>{list.map((p) => (
        <div className="chk" key={p.name}><span>{p.name} <small className="muted">{p.status}{p.description ? ' · ' + p.description : ''}</small></span><span><button className="ghost" onClick={() => setF({ name: p.name, description: p.description || '', status: PASS_STATUS.includes(String(p.status).toUpperCase()) ? String(p.status).toUpperCase() : 'CLEAR' })}>Edit</button> <button className="ghost" onClick={() => del(p.name)}>Remove</button></span></div>
      ))}</div>}
    </section>
  );
}

export function MapSettings() {
  const [c, setC] = useState(null); const [url, setUrl] = useState(''); const [attr, setAttr] = useState(''); const [msg, setMsg] = useState('');
  const load = useCallback(async () => { const r = await api('/api/location/config'); if (r.ok) { setC(r); setUrl(r.isDefault ? '' : r.tileUrl || ''); setAttr(r.isDefault ? '' : r.attribution || ''); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!c) return <div className="muted">Loading…</div>;
  async function save(reset) { const r = await api('/api/location/config', { method: 'PUT', body: reset ? { tileUrl: '', attribution: '' } : { tileUrl: url, attribution: attr } }); setMsg(r.ok ? (reset ? 'Reset to the OpenStreetMap default.' : 'Saved.') : r.msg || 'Could not save'); if (r.ok) load(); }
  return (
    <section className="card">
      <h2>Live map</h2>
      <p className="muted" style={{ marginTop: 0 }}>The live map shows units on shift that are sharing their phone's location. It uses OpenStreetMap unless you set another map tile source below.</p>
      <div className="form-grid">
        <label style={{ gridColumn: '1 / -1' }}>Tile URL (https, with {'{z}'} {'{x}'} {'{y}'})<input className="f" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tile.openstreetmap.org/{z}/{x}/{y}.png" /></label>
        <label style={{ gridColumn: '1 / -1' }}>Credit line shown on the map<input className="f" value={attr} onChange={(e) => setAttr(e.target.value)} /></label>
      </div>
      <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}><button className="btn sm" onClick={() => save(false)}>Save</button><button className="ghost" onClick={() => save(true)}>Reset to default</button><span className="muted">{msg}</span></div>
    </section>
  );
}
