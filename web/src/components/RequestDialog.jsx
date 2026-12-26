import Modal from './Modal.jsx';
import { NewRequest } from './Requests.jsx';

// Opens from a shift (with the shift already filled in) or from the Requests page.
export default function RequestDialog({ pre, onClose, onDone }) {
  return (
    <Modal title="New request" onClose={onClose}>
      <NewRequest pre={pre} onDone={(m) => { onDone(m); onClose(); }} />
    </Modal>
  );
}
