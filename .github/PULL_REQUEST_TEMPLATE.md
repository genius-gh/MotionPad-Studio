## What and why

<!-- One or two sentences: what changes, and what was wrong or missing. -->

## How it was checked

<!-- Commands and results, for example: npm run test:fast, python3 tools/check-public.py, node plugin/sync-skills.mjs --check -->

## Checklist

- [ ] `npm run test:fast` passes (and the full suite if the change touches export, keys or the kits)
- [ ] `python3 tools/check-public.py` passes
- [ ] A changed skill was copied with `node plugin/sync-skills.mjs`
- [ ] No key, passphrase, personal path, address or e-mail in the change
- [ ] Docs and README say what is true after this change
- [ ] Every commit is signed off (`git commit -s`, Developer Certificate of Origin)
