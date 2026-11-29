import json
from pathlib import Path

TUTORIAL_ON_LAUNCH_KEY = "show_tutorial_on_launch"


def get_tutorial_on_launch(settings_path: Path) -> bool:
    try:
        settings = json.loads(settings_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return True

    if not isinstance(settings, dict):
        raise ValueError("Application settings must be a JSON object.")
    value = settings.get(TUTORIAL_ON_LAUNCH_KEY, True)
    if not isinstance(value, bool):
        raise ValueError("The tutorial launch setting must be a boolean.")
    return value


def set_tutorial_on_launch(settings_path: Path, enabled: bool) -> None:
    if not isinstance(enabled, bool):
        raise ValueError("The tutorial launch setting must be a boolean.")

    try:
        settings = json.loads(settings_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        settings = {}

    if not isinstance(settings, dict):
        raise ValueError("Application settings must be a JSON object.")

    settings[TUTORIAL_ON_LAUNCH_KEY] = enabled
    settings_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = settings_path.with_suffix(f"{settings_path.suffix}.tmp")
    temporary_path.write_text(
        json.dumps(settings, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary_path.replace(settings_path)
