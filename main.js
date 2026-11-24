// Opens the focused terminal's screen and history in nvim, read-only, in a new tab, for
// what copy mode can't do: block select (Ctrl+V), search, and so on. Opened with
// Ctrl+Shift+X; :q closes the tab and goes back to the tab it was opened from. A popup
// with nothing to show: it opens the tab and closes itself.

import { View, div } from "gpui-kit";
import { focused, terminals, run, home, props, closeOverlay, notify } from "herdr";

// Lines of history above the screen; nvim handles far more, but hc read sends it all at once.
// Only at a shell: hc reads a full-screen program's history by scrolling it, which takes
// seconds, so then only its screen.
const HISTORY = 10000;

// Runs in the new tab's terminal, which has hc and herdr-app on its PATH. $1 is the
// terminal to read, $2 the tab to go back to, $3 the lines of history. Herdr's launcher
// starts a shell after the program, so the script closes its own tab, found from the
// terminal's labels.
const SCRIPT = `f=$(mktemp) || exit 1
hc read --lines "$3" "$1" > "$f" && nvim -R + "$f"
rm -f "$f"
self=$(hc get "$HC_TERMINAL_ID" --json | sed -n 's/.*"herdr\\.tab":"\\([^"]*\\)".*/\\1/p')
herdr-app do tab.select "{\\"id\\":\\"$2\\"}" >/dev/null
[ -n "$self" ] && herdr-app do tab.close "{\\"id\\":\\"$self\\"}" >/dev/null`;

export default class Scrollback extends View {
  init() {
    const at = focused();
    if (at?.terminal) {
      run("tab.new", {
        name: "scrollback",
        // Not the terminal's own folder: an .envrc there makes the shell load direnv first.
        folder: home(),
        argv: ["sh", "-c", SCRIPT, "sh", at.terminal, at.tab, String(atShell(at.terminal) ? HISTORY : 0)],
      });
    } else {
      notify({ title: "Scrollback", body: "Focus a terminal first.", level: "warning" });
    }
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}

/** Whether a shell, not a program it started, is in front in `terminal`. */
const atShell = (/** @type {string} */ terminal) => terminals().find((t) => t.address === terminal)?.program?.shell === true;
