import json
from pathlib import Path

import pytest

from app_settings import get_tutorial_on_launch, set_tutorial_on_launch


def test_tutorial_is_enabled_when_no_settings_exist(tmp_path: Path):
    assert get_tutorial_on_launch(tmp_path / "settings.json") is True


def test_tutorial_launch_setting_is_persisted(tmp_path: Path):
    path = tmp_path / "config" / "settings.json"
    set_tutorial_on_launch(path, False)
    assert get_tutorial_on_launch(path) is False

    set_tutorial_on_launch(path, True)
    assert get_tutorial_on_launch(path) is True
    assert json.loads(path.read_text(encoding="utf-8")) == {
        "show_tutorial_on_launch": True
    }


@pytest.mark.parametrize(
    "content",
    ['[]', '{"show_tutorial_on_launch": "false"}'],
)
def test_invalid_tutorial_setting_is_reported(tmp_path: Path, content: str):
    path = tmp_path / "settings.json"
    path.write_text(content, encoding="utf-8")
    with pytest.raises(ValueError):
        get_tutorial_on_launch(path)
