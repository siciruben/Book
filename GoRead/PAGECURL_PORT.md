# PageCurl web adaptation

GoRead keeps its browser/PWA architecture and replaces the previous turn profile with
a WebGL page-curl adaptation inspired by the interaction model of
[oleksandrbalan/pagecurl](https://github.com/oleksandrbalan/pagecurl).

The upstream project is an Android library for Jetpack Compose (Kotlin), so it
cannot be imported directly into this HTML/CSS/JavaScript application. This
implementation is a browser-side adaptation, not a bundled copy of the Kotlin
library. It preserves GoRead's `GoCurl.init(st, card, reader)` integration,
DOM-rendered page text, swipe handling, and the existing non-WebGL fallback.

The adaptation follows the upstream project's user-facing ideas: a drag-driven
page edge, a curled page with a visible reverse side, and configurable-feeling
fold/shadow behavior. The geometry and rendering code in `js/curl.js` are
implemented for GoRead/WebGL.

Upstream reference: https://github.com/oleksandrbalan/pagecurl
