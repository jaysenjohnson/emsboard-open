import { useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import DateInput from './DateInput.jsx';

const TYPES = ['Patient / Medical', 'Vehicle / Accident', 'Workplace Injury', 'Equipment Failure', 'Security / Threat', 'Other'];
const SEV = ['Low', 'Medium', 'High', 'Critical'];
const pad = (n) => String(n).padStart(2, '0');

export default function IncidentModal({ onClose, onDone }) {
  const now = new Date();
  const [f, setF] = useState({ title: '', date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, location: '', type: TYPES[0], severity: 'Low', peopleInvolved: '', description: '', actionsTaken: '' });
  const [err, setErr] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr('');
    if (!f.title.trim() || !f.description.trim()) return setErr('Title and “What happened?” are required.');
    setBusy(true);
    try {
      const r = await api('/api/incidents', { method: 'POST', body: f });
      if (r.ok) { setOk(true); onDone?.(); window.dispatchEvent(new Event('emsboard:incident')); setTimeout(onClose, 1400); } else { setErr(r.msg || 'Could not send the report'); setBusy(false); }
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal title="Report an incident" onClose={onClose} wide>
      <form onSubmit={submit} className="modal-b" style={{ padding: 0 }}>
        <div className="muted">Supervisors are notified immediately.</div>
        <label>Incident title *<input className="f" maxLength={120} value={f.title} onChange={set('title')} autoFocus /></label>
        <div className="form-grid">
          <label>Date<DateInput className="f" value={f.date} onChange={set('date')} /></label>
          <label>Time<input className="f" type="time" value={f.time} onChange={set('time')} /></label>
          <label>Location<input className="f" maxLength={120} value={f.location} onChange={set('location')} /></label>
          <label>Type<select className="f" value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Severity<select className="f" value={f.severity} onChange={set('severity')}>{SEV.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        <label>People involved<input className="f" maxLength={500} value={f.peopleInvolved} onChange={set('peopleInvolved')} /></label>
        <label>What happened? *<textarea className="f area" maxLength={5000} rows={4} value={f.description} onChange={set('description')} /></label>
        <label>Actions taken<textarea className="f area" maxLength={2000} rows={2} value={f.actionsTaken} onChange={set('actionsTaken')} /></label>
        {err && <div className="err">{err}</div>}
        {ok && <div className="note">Incident reported. Supervisors have been notified.</div>}
        <div className="modal-f"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" disabled={busy || ok}>{busy ? 'Sending…' : 'Submit report'}</button></div>
      </form>
    </Modal>
  );
}
