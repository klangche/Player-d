Type: enhancement
Summary: Added `.github/workflows/readme.yml`. On every push to `dev` or `main` it builds the WebGUI, takes screenshots with Playwright at 390 px and 1440 px, writes them to `docs/images/`, and regenerates the README block with `VERSION`, the latest release tag and every feature flag. The job commits the result back with `[skip ci]`.
Breaking: none
