# Your author key, in plain words

Back it up now. This is for you, the person making the game: backing it up asks for a passphrase of yours, which you type on a page in your browser (or in your own terminal) and which never goes through an agent.

## What the key is

When you export a game, Studio signs the package with a small secret file, your author key. The signature is how a phone knows two packages come from the same maker. Packages signed with the same key are updates of one game; a package signed with another key counts as a different game.

You make the key once: your first `export` creates it (without a passphrase, and tells you to back it up), or you run `mpstudio keygen` in your own terminal, which offers a passphrase (without a terminal it creates the key with none; add one afterwards, see below). It lives in a folder outside your projects. Studio shows its fingerprint (a short public code) in `mpstudio status`.

## Back it up now

```
mpstudio key backup
```

A page opens in your browser. You type a backup passphrase twice (and the key's own passphrase, if it has one); Studio seals the backup, checks that it opens, and your browser downloads it as `motionpad-key-<first 4 characters of the fingerprint>.mpkey`. The agent can start this but never sees the passphrase or the file. In a terminal of your own, `mpstudio key export <file>` does the same and writes the file you name. The done page after an export has a "back up the key" button too. Studio does not know where your browser saved the file; move it somewhere safe.

The backup is encrypted under the passphrase you chose. The file written is encrypted, so a copy that leaks is not enough to use your key. Keep the file somewhere safe and outside every project and repository (a password manager's attachments, an encrypted drive). Keep the passphrase apart from the file. If you forget the backup passphrase the backup cannot be opened and nobody can recover it for you.

`mpstudio status` says `backed up: yes (date)` or `backed up: never`. The first time you export with a key that was never backed up, Studio warns you and asks.

## A passphrase on the key itself (optional)

`mpstudio key protect` (a page in your browser, or your own terminal) adds a passphrase; the "set a passphrase" button on the done page of an export does too, while the key has none. With one, a copy of the key file alone is not enough to sign as you. Without one, nothing stands between a program that runs as you (an agent that exports for you included) and a signature. You then type it on every export, on a page Studio opens in your browser: never into the agent. `mpstudio key unprotect` removes it; its page asks you to tick that any program running as you can then sign with the key. A forgotten passphrase cannot be recovered; the backup is your way back.

## Moving to a second computer

1. On the old computer: `mpstudio key export <file>`.
2. Carry the file and tell yourself the passphrase (do not send both through the same channel).
3. On the new computer: `mpstudio key import <file>`; in a terminal it asks the backup passphrase and, if you want, a passphrase for the stored key. When an agent starts it, a page opens where you choose the file and type the same.
4. Run `mpstudio status`: the fingerprint must be the same as before.

Two computers holding the same key work, but every extra copy is another place it can be stolen from. Delete copies you no longer need.

## If it is lost

You can no longer sign updates to games you have already shared. You can make a new key and export your game again, but a phone treats that as a different game: it does not replace the old one and does not carry its saved state. If you have the backup, `mpstudio key import <file> --force` brings the old key back. On the page an agent opens, replacing or restoring over a key that still works is refused until a backup of it is recorded, and you must also type the first 4 characters of its fingerprint. In your own terminal `keygen --force` and `key import --force` are not refused that way, so back the key up first.

## If it is stolen

Anyone with the key file (and its passphrase, if you set one) can sign packages that look like yours. What you can do: switch to a new key (`mpstudio keygen --force`; started by an agent, its page needs a recorded backup of the current key first, so run `key backup` if you have none) and tell your players the new game is the real one. What you cannot do: take the old key back from the thief or make already shared packages stop validating. A passphrase on the key and an encrypted backup are what make theft hard in the first place.

## What never to do

Never paste the key file, a backup or a passphrase into a chat, an issue, a commit or an agent prompt. Never keep a backup inside a project folder or a git repository. `key export <file>` in your own terminal refuses to write one there and makes the file readable only by you; `key backup` is a browser download, so your browser chooses where the file goes and who can read it: move it somewhere private yourself.
