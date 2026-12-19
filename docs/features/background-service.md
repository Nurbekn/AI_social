# Background Service

## Purpose

Run AI OS independently of the browser and terminal.

## Service

ai-os-v2.service

## Location

~/.config/systemd/user/ai-os-v2.service

## Commands

- systemctl --user start ai-os-v2
- systemctl --user stop ai-os-v2
- systemctl --user restart ai-os-v2
- systemctl --user status ai-os-v2
- journalctl --user -u ai-os-v2 -f
