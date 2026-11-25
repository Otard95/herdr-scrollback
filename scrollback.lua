-- nvim's config for scrollback (nvim --clean -u this): no chrome, the terminal's own
-- background, and the last line at the bottom, so the text stays where it was on screen.
local o = vim.opt
o.number = false
o.relativenumber = false
o.signcolumn = "no"
o.laststatus = 0
o.cmdheight = 0
o.ruler = false
o.showmode = false
o.showcmd = false
o.shortmess:append("aFIWcs")
o.scrolloff = 0
o.wrap = false
o.list = false
o.cursorline = false
o.fillchars = { eob = " " }
o.swapfile = false
o.mouse = "a"

vim.cmd("syntax off")
for _, group in ipairs({ "Normal", "NormalNC", "EndOfBuffer" }) do
  vim.api.nvim_set_hl(0, group, {})
end

vim.keymap.set("n", "q", "<cmd>qa!<cr>")

-- Every yank also goes to the system clipboard through the terminal (OSC 52).
vim.api.nvim_create_autocmd("TextYankPost", {
  callback = function()
    local text = table.concat(vim.v.event.regcontents, "\n") .. (vim.v.event.regtype == "V" and "\n" or "")
    vim.api.nvim_chan_send(2, "\27]52;c;" .. vim.base64.encode(text) .. "\7")
  end,
})

vim.api.nvim_create_autocmd("VimEnter", {
  callback = function()
    vim.cmd("normal! Gzb")
    vim.fn.search("\\S", "bcW")
  end,
})
