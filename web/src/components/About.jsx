import Modal from './Modal.jsx';

export const COPYRIGHT_LINE = '© 2026 Jaysen Johnson. MIT License.';
const REPO = 'https://github.com/jaysenjohnson/emsboard-open';

export default function About({ onClose }) {
  const link = (href, t) => <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--info)' }}>{t}</a>;
  return (
    <Modal title="About and copyright" onClose={onClose}>
      <p><b>EMSBoard</b> · Version 2.0.0</p>
      <p>{COPYRIGHT_LINE}</p>
      <p>Released under the {link(REPO + '/blob/main/LICENSE', 'MIT License')}. Source code: {link(REPO, 'emsboard-open')}.</p>
      <p className="muted">Data sources: weather alerts and forecasts from the National Weather Service (weather.gov); air quality from AirNow (airnow.gov, U.S. EPA); road conditions from WSDOT and the state 511 or TripCheck feeds you enable. Each remains the property of its provider and is used under the terms of that provider.</p>
      <p className="muted">EMSBoard is a situational-awareness display. It does not replace official dispatch, CAD or agency protocols, and data from outside sources may be delayed or incomplete. Agency names and logos belong to their respective owners.</p>
      <p className="muted">Location: while you are on shift, the EMSBoard mobile page shares your unit's position with dispatch so it appears on the live map. Sharing stops when your shift ends.</p>
      <div className="modal-f"><button className="btn sm" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
