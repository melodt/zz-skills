# Bundled Archify subset

Source: <https://github.com/tt-a1i/archify>, copied from the local `2.17.0-dev.1` distribution. The architecture renderer, shared rendering dependencies, browser template, artifact checker and architecture schemas are retained. The extension owns its bundle, rendering orchestration and detail views. No upstream CLI, update checker or network update process is called. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.

Local template changes: remove remote Google Fonts requests; use the existing system-font fallback for offline reading. Disable adaptive reader fitting and dynamic navigation clearance in `data-fa-compact` frames. Their height follows content, with navigation laid out below the canvas in normal flow.
