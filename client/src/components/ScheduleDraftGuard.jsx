import { useState } from 'react';
import Modal from './Modal.jsx';

function ScheduleDraftGuard({ error, onSave, onDiscard, onStay }) {
    const [saving, setSaving] = useState(false);

    async function handleSave() {
        if (saving) {
            return;
        }
        setSaving(true);
        try {
            await onSave();
        } finally {
            setSaving(false);
        }
    }

    let handleClose = onStay;
    let saveLabel = 'Save';
    if (saving) {
        handleClose = function () {};
        saveLabel = 'Saving…';
    }

    return (
        <Modal
            title="Keep your availability changes?"
            description="Save to publish, discard the draft, or stay here."
            onClose={handleClose}
            className="draft-dialog"
        >
            <div>
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="modal-actions">
                    <button
                        type="button"
                        autoFocus
                        className="btn primary"
                        disabled={saving}
                        onClick={handleSave}
                    >
                        {saveLabel}
                    </button>
                    <button type="button" className="btn" disabled={saving} onClick={onDiscard}>
                        Discard
                    </button>
                    <button type="button" className="btn" disabled={saving} onClick={onStay}>
                        Stay
                    </button>
                </div>
            </div>
        </Modal>
    );
}

export default ScheduleDraftGuard;
