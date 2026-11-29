import Modal from "./Modal";

export default function SettingsModal({
  open,
  showTutorialOnLaunch,
  error,
  onTutorialOnLaunchChange,
  onStartTutorial,
  onClose,
}: {
  open: boolean;
  showTutorialOnLaunch: boolean;
  error: string | null;
  onTutorialOnLaunchChange: (enabled: boolean) => void;
  onStartTutorial: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Settings">
      <div className="app-settings">
        {error && <p role="alert">{error}</p>}
        <label className="app-settings__toggle">
          <input
            type="checkbox"
            checked={showTutorialOnLaunch}
            onChange={(event) =>
              onTutorialOnLaunchChange(event.currentTarget.checked)
            }
          />
          <span>Show tutorial on launch</span>
        </label>
        <p className="app-settings__description">
          When enabled, the getting started guide appears each time you open
          HEAL. You can dismiss it at any time.
        </p>
        <button
          type="button"
          className="app-settings__start"
          onClick={onStartTutorial}
        >
          Start tutorial now
        </button>
      </div>
    </Modal>
  );
}
