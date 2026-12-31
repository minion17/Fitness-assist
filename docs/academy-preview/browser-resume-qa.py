"""Compatibility entry point; interruption checks are included in the guide suite."""
import runpy
from pathlib import Path
runpy.run_path(str(Path(__file__).with_name("browser-guides-qa.py")),run_name="__main__")
