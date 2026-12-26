import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Card, History, deleteRequest, confirmDelete } from '../components/Requests.jsx';
import RequestDialog from '../components/RequestDialog.jsx';

export default function Requests() {
  const [d, setD] = useState(null); const [tab, setTab] = useState(null); const [msg, setMsg] = useState(''); const [dlg, setDlg] = useState(false);
  const load = useCallback(async () => { try { const r = await api('/api/shift-requests'); if (r.ok) setD(r); } catch {} }, []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (d && !tab) setTab(d.isManager && d.toApprove.length ? 'approve' : 'mine'); }, [d, tab]);
  const changed = () => { load(); window.dispatchEvent(new Event('requests-changed')); };
  const del = async (r) => { if (!confirmDelete(r)) return; const x = await deleteRequest(r.id); setMsg(x.msg || ''); changed(); };
  const act = async (path, body) => { const r = await api(path, { method: 'POST', body }); setMsg(r.msg || ''); changed(); };
  if (!d || !tab) return <div className="muted">Loading…</div>;
  const tabs = [['mine', 'My requests' + (d.forMe.length ? ` (${d.forMe.length})` : '')], ...(d.isManager ? [['approve', `To approve${d.toApprove.length ? ` (${d.toApprove.length})` : ''}`], ['history', 'History']] : [])];
  return (
    <>
      <div className="page-head">
        <h1 className="page-title" style={{ margin: 0 }}>Shift requests</h1>
        <div className="grow" />
        <button className="btn sm" onClick={() => setDlg(true)}>+ New request</button>
      </div>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); setMsg(''); }}>{l}</button>)}</div>
      {msg && <div className="note">{msg}</div>}
      <section className="card">
        {tab === 'mine' && <>
          {d.forMe.length > 0 && <><div className="crew-h">Waiting for your answer</div>{d.forMe.map((r) => (
            <Card key={r.id} r={r}>
              <button className="btn sm" onClick={() => act(`/api/shift-requests/${r.id}/respond`, { accept: true })}>Accept</button>
              <button className="ghost" onClick={() => act(`/api/shift-requests/${r.id}/respond`, { accept: false })}>Decline</button>
            </Card>
          ))}</>}
          <div className="crew-h">Your requests</div>
          {d.mine.length ? d.mine.map((r) => (
            <Card key={r.id} r={r}>{r.mine && ['PENDING_PEER', 'PENDING'].includes(r.status) && <button className="ghost" onClick={() => act(`/api/shift-requests/${r.id}/cancel`)}>Cancel</button>}</Card>
          )) : <div className="empty">No requests yet. Use “New request”, or the Request buttons on the Shifts page.</div>}
        </>}
        {tab === 'approve' && (d.toApprove.length ? d.toApprove.map((r) => (
          <Card key={r.id} r={r}>
            <button className="btn sm" onClick={() => act(`/api/shift-requests/${r.id}/decide`, { approve: true })}>Approve</button>
            <button className="ghost" onClick={() => act(`/api/shift-requests/${r.id}/decide`, { approve: false })}>Deny</button>
            <button className="ghost danger" onClick={() => del(r)}>Delete</button>
          </Card>
        )) : <div className="empty">Nothing waiting for approval</div>)}
        {tab === 'history' && <History />}
      </section>
      {dlg && <RequestDialog onClose={() => setDlg(false)} onDone={(m) => { setMsg(m); setTab('mine'); changed(); }} />}
    </>
  );
}
