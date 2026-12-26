import { useLocation } from 'react-router-dom';
export default function Placeholder() {
  const { pathname } = useLocation();
  const name = pathname.replace('/', '') || 'This page';
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h2 style={{ textTransform: 'capitalize' }}>{name}</h2>
      <p className="muted">This screen has not been rebuilt in the new design yet. It is still available in the classic app, which uses the same data.</p>
      <a href="/">Open the classic app →</a>
    </div>
  );
}
