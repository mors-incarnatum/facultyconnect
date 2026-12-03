export default function StatusConfirmation({ prompt, confirmLabel, submitting, onKeep, onConfirm }) {
    let label = confirmLabel;
    if (submitting) {
        label = 'Saving…';
    }

    return (
        <div className="notice warn status-confirmation" role="group" aria-label="Confirm status change">
            <p>{prompt}</p>
            <div className="btn-row">
                <button type="button" autoFocus className="btn" disabled={submitting} onClick={onKeep}>
                    Keep request
                </button>
                <button type="button" className="btn danger" disabled={submitting} onClick={onConfirm}>
                    {label}
                </button>
            </div>
        </div>
    );
}
