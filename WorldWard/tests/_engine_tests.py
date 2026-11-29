"""Let App tests reuse the Engine's own test fixtures (FulcrumEngine/tests)."""
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
if str(APP) not in sys.path:
    sys.path.insert(0, str(APP))
from engine_paths import ENGINE_ROOT  # noqa: E402

for folder in (ENGINE_ROOT / 'runtime', ENGINE_ROOT / 'tests'):
    if folder.is_dir() and str(folder) not in sys.path:
        sys.path.append(str(folder))
