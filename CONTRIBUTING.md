# Send a change

A page that only you want belongs in `local/`, and any other change of your own can just stay in your folder. To share one, keep it to one thing, and make sure that nothing private and nothing from work is in it. By sending it you share it under the MIT license.

For the Claude that does it, in this order:

1. `./homebase check` is green, and so is `./homebase test <page>` for each page you changed. If a test couldn't run, say so in the pull request.
2. `git remote get-url --push origin`. If it says `no-push`, stop: this is a work computer.
3. `gh auth status`. If that fails, ask the user to run `gh auth login`. Tell the user the name of the account: it will stand next to this change in public, for good. Go on after a yes. If the user already said that their account's name may be there, that's the yes.
4. `gh repo fork --remote` makes the user's own copy on GitHub, and `origin` is that copy from then on. Only there can you push. Then `git switch -c <what-it-does>`.
5. For this folder only, with both values from `gh api user`: `git config user.name <login>` and `git config user.email <id>+<login>@users.noreply.github.com`.
6. Commit. `git log --format='%an %ae %cn %ce' upstream/main..` may only show that login and that address. If it shows anything else: `git commit --amend --reset-author --no-edit`.
7. `git push -u origin HEAD`, `gh pr create --title "…" --body "…"`, `git switch main`. If something looks different now, the user can drag the two pictures from `build/look/` into the pull request. Never use pictures of a page in `local/`.
8. Tell the user: "Until your change is taken, your own Homebase runs without it. `git switch <what-it-does>` in its folder brings it back, and `git switch main` before the next update."

It's taken as one commit under your name, so GitHub will call the pull request closed, not merged.
