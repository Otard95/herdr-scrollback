// Shows the focused terminal's screen and history in nvim, read-only, in its own pane,
// for what copy mode can't do: block select (Ctrl+V), search, and so on. Opened with
// Ctrl+Shift+X; q puts the terminal back. A popup with nothing to show: it starts nvim
// and closes itself.
//
// Herdr takes 300-450 ms to pick up a new terminal, and terminal.show ignores one it
// hasn't picked up yet. So a standby terminal waits, already picked up, on a FIFO: the
// mod shows it in the pane, then tells it what to read. Each use starts the next standby.

import { View, div } from "gpui-kit";
import { focused, terminals, run, exec, home, appHome, props, closeOverlay, notify } from "herdr";

// Lines of history above the screen; nvim handles far more, but hc read sends it all at once.
// Only at a shell: hc reads a full-screen program's history by scrolling it, which takes
// seconds, so then only its screen.
const HISTORY = 10000;
// How long a new standby may take to be picked up, on the first use after a restart.
const PICKUP_WAIT_MS = 3000;
const LABEL = "scrollback";

// Runs in the standby terminal. $1: nvim's config. Its FIFO gets two lines: first the
// terminal to read, its pane, the lines of history and the pane's size; then where the
// cursor was, as rows up from the last row and a column ("- -": not known). It opens the
// FIFO read-write, so a writer closing it isn't an end of file. It waits for its
// own terminal to take the pane's size, so nvim lays out the text as it was on screen.
// nvim --clean --noplugin skips your config and plugins: it starts in 20 ms, not 270 ms.
const STANDBY = `fifo=/tmp/herdr-scrollback-$HC_TERMINAL_ID
trap 'rm -f "$fifo"' EXIT
rm -f "$fifo"; mkfifo "$fifo" || exit 1
exec 3<>"$fifo"
read -r target pane lines rows cols <&3
hc label "$HC_TERMINAL_ID" ${LABEL}=busy >/dev/null
f=$(mktemp) || exit 1
hc read --lines "$lines" "$target" > "$f"
i=0
while [ "$(stty size)" != "$rows $cols" ] && [ $i -lt 100 ]; do sleep 0.005; i=$((i + 1)); done
read -r up col <&3
exec 3<&-
rm -f "$fifo"
SCROLLBACK_UP=$up SCROLLBACK_COL=$col nvim --clean --noplugin -n -R -u "$1" "$f"
rm -f "$f"
herdr-app do terminal.show "{\\"pane\\":\\"$pane\\"}" >/dev/null`;

export default class Scrollback extends View {
  init(_props, cx) {
    const at = focused();
    const overlay = props()?.overlay;
    if (!overlay) return; // herdr-app check: start nothing
    if (!at?.terminal || !at.pane) {
      notify({ title: "Scrollback", body: "Focus a terminal first.", level: "warning" });
      closeOverlay(overlay);
      return;
    }
    const { terminal, pane } = at;
    // Closing the popup cancels its pending calls, so it closes once they're done.
    cx.spawn(async (cx) => {
      try {
        await open(terminal, pane, cx);
      } catch (error) {
        notify({ title: "Scrollback", body: String(error), level: "error" });
      }
      closeOverlay(overlay);
    });
  }

  render() {
    return div();
  }
}

/**
 * @param {string} terminal
 * @param {string} pane
 */
async function open(terminal, pane, cx) {
  const source = terminals().find((t) => t.address === terminal);
  const standby = idle() ?? (await pickedUp(await start(), cx));
  // The cursor's cell, and the last row: Herdr only reports them as a selection.
  run("terminal.select", { terminal, at: "cursor", mode: "cell" });
  run("terminal.adjust_selection", { terminal, direction: "end" });
  run("terminal.show", { terminal: standby, pane });
  const cursor = await cursorOf(terminal, cx);
  run("terminal.clear_selection", { terminal });
  const lines = source?.program?.shell === true ? HISTORY : 0;
  // Both lines in one exec: each exec costs a round trip nvim would wait for.
  await send(standby, [
    [terminal, pane, lines, source?.rows ?? 0, source?.cols ?? 0],
    cursor ? [cursor.up, cursor.col] : ["-", "-"],
  ]);
  await start();
}

/**
 * Writes lines of words to a standby's FIFO.
 * @param {string} standby
 * @param {(string | number)[][]} lines
 */
async function send(standby, lines) {
  const fifo = `/tmp/herdr-scrollback-${standby}`;
  const text = lines.map((words) => words.join(" ")).join("\n");
  const sent = await exec("sh", ["-c", 'printf "%s\\n" "$1" > "$0"', fifo, text], { timeout: 1000 });
  if (sent.code !== 0) throw new Error(`standby ${standby} took no order: ${sent.stderr.trim()}`);
}

// Herdr reports a selection a frame after the command.
const SELECTION_WAIT_MS = 100;

/**
 * Where the cursor is, from the selection open() made: its start is the cursor and its
 * end the last row. Null when Herdr doesn't report it in time.
 * @param {string} terminal
 * @returns {Promise<{ up: number, col: number } | null>}
 */
async function cursorOf(terminal, cx) {
  const until = Date.now() + SELECTION_WAIT_MS;
  for (;;) {
    const sel = terminals().find((t) => t.address === terminal)?.selection;
    if (sel && sel.end.row >= sel.start.row && (sel.end.row > sel.start.row || sel.end.col > sel.start.col)) {
      return { up: sel.end.row - sel.start.row, col: sel.start.col };
    }
    if (Date.now() > until) return null;
    await cx.sleep(8);
  }
}

/** A standby Herdr picked up, waiting for an order. */
const idle = () => terminals().find((t) => t.labels?.[LABEL] === "standby")?.address ?? null;

/** Starts a standby terminal, and returns its address. */
async function start() {
  const result = await exec("hc", [
    "run", "--bg", "--json", "--no-parent", "--rm", "--label", `${LABEL}=standby`, "--cwd", home(),
    "--", "sh", "-c", STANDBY, "sh", `${appHome()}/mods/scrollback/scrollback.lua`,
  ]);
  const address = result.code === 0 ? JSON.parse(result.stdout)?.address : null;
  if (!address) throw new Error(result.stderr.trim() || "hc run gave no terminal");
  return address;
}

/**
 * Waits until Herdr picked up `address`, for the first use after a restart.
 * @param {string} address
 */
async function pickedUp(address, cx) {
  const until = Date.now() + PICKUP_WAIT_MS;
  while (!terminals().some((t) => t.address === address)) {
    if (Date.now() > until) throw new Error(`Herdr never picked up terminal ${address}`);
    await cx.sleep(16);
  }
  return address;
}
