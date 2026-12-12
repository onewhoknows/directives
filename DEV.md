# How to fix `Error: Command failed: git push`
1. `ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_new -C "<your first name>-laptop"`
1. Leave the passphrase empty
1. `cat ~/.ssh/id_ed25519_new.pub`
1. Copy the key
1. https://github.com/settings/keys
1. New SSH key
1. Title: `<your first name>-laptop`
1. Key Type: `Authentication key`
1. Key: `<paste the key here>`
1. Download VsCode Plugin `Remote SSH`
1. `codium ~/.ssh/config` (VsCodium) or `code ~/.ssh/config` (VsCode)
1. Append this to the file:
  ```txt
  Host github.com
    IdentityFile ~/.ssh/id_ed25519_new
    IdentitiesOnly yes
  ```
1. Save file
1. Test it
    - `ssh -T git@github.com`
    - `Hi <github_username>! You've successfully authenticated, but GitHub does not provide shell access.`
1. On first deploy an additional flow may happen w/ a pass code, on subsequent deploy's this won't happen
