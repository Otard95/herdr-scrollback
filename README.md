# herdr-scrollback

A [Herdr](https://github.com/herdrdev/herdr-app) mod that shows a terminal's screen and history in nvim, read-only. Use it for what Herdr's selection cannot do, such as a block selection (Ctrl+V) or a search.

- nvim opens in the same pane, in place of the terminal. Nothing else on the screen moves.
- The text stays where it was on the screen. The nvim cursor starts where the terminal cursor was.
- nvim starts in about 30 ms. A standby terminal waits in the background, ready to show.
- Every yank also goes to the system clipboard (OSC 52).
- `q` closes nvim and shows the terminal again.

## Requirements

- `nvim` and `hc` on the login `PATH`. Herdr runs mod programs with your login environment.
- The mod folder must be `mods/scrollback`, because the mod finds its nvim config there.

## Install

1. Clone the mod into the mods folder:

   ```sh
   git clone https://github.com/Otard95/herdr-scrollback ~/.config/herdr-app/mods/scrollback
   ```

2. Bind a key in `keys.json`:

   ```json
   "ctrl-shift-x": "mod.open:scrollback"
   ```

## How it works

Herdr needs 300 to 450 ms to show a new terminal. Thus, the mod keeps a standby terminal ready. When you push the key, the mod shows the standby terminal in the pane and sends it the terminal to read. The standby terminal reads the text with `hc read` and starts nvim. Then the mod starts the next standby terminal.

The mod gets the history only when a shell is in front. For a full-screen program, such as an agent or an editor, `hc read` scrolls the program to read its history, which takes seconds. Thus, the mod reads only the screen for these programs.

nvim runs with `--clean --noplugin` and the settings in `scrollback.lua`. Your own nvim config does not load.
