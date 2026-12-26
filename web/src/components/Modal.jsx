import { useEffect } from 'react';
export default function Modal({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { maxWidth: 720 } : null} role="dialog" aria-modal="true">
        <div className="modal-h"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-b">{children}</div>
      </div>
    </div>
  );
}
