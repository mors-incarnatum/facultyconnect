export default function CopyHoursDrawer({
    weekly,
    sourceDayIndex,
    sourceDayName,
    copyTargetDays,
    onToggleTarget,
    onApply,
    onCancel,
}) {
    function handleApplyAll() {
        const allOtherIndices = weekly
            .map(function (_, index) { return index; })
            .filter(function (index) { return index !== sourceDayIndex; });
        onApply(sourceDayIndex, allOtherIndices);
    }

    return (
        <div className="inline-copy-drawer" role="region" aria-label={`Copy ${sourceDayName} hours to other days`}>
            <span className="copy-prompt">Copy {sourceDayName} to:</span>
            <div className="copy-target-pills" role="group" aria-label="Destination days">
                {weekly.map(function (targetRow, targetIndex) {
                    if (targetIndex === sourceDayIndex) {
                        return null;
                    }
                    const isChecked = copyTargetDays.includes(targetIndex);
                    return (
                        <label key={targetRow.day} title={targetRow.day}>
                            <input
                                type="checkbox"
                                aria-label={`Copy to ${targetRow.day}`}
                                checked={isChecked}
                                onChange={function () { onToggleTarget(targetIndex); }}
                            />
                            {targetRow.day.slice(0, 3)}
                        </label>
                    );
                })}
            </div>
            <div className="copy-drawer-actions">
                <button
                    type="button"
                    className="btn sm primary"
                    disabled={!copyTargetDays.length}
                    onClick={function () { onApply(sourceDayIndex, copyTargetDays); }}
                >
                    Apply
                </button>
                <button type="button" className="btn sm" onClick={handleApplyAll}>
                    All weekdays
                </button>
                <button type="button" className="btn sm link-btn" onClick={onCancel}>
                    Cancel
                </button>
            </div>
        </div>
    );
}
