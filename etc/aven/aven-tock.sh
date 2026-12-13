# Aven custom command: start or stop tock on the focused task.
#
# Aven writes the task as JSON on stdin. If tock is already tracking this task
# (its Aven ref is among the running activity's tags) it stops; otherwise it
# starts an activity for it, which ends whatever tock was tracking before.
input=$(cat)

ref=$(jq -r '.selection.primary.ref // empty' <<<"$input")
if [[ -z $ref ]]; then
  echo "aven-tock: no task selected" >&2
  exit 1
fi
## tock 2.1's Timewarrior backend mangles double quotes in descriptions
title=$(jq -r '.selection.primary.task.title | gsub("\""; "'"'"'")' <<<"$input")
project=$(jq -r '.selection.primary.project.key // .workspace.key // "inbox"' <<<"$input")

if tock current --json | jq -e --arg ref "$ref" 'any(.[]?; (.tags // []) | index($ref))' >/dev/null; then
  tock stop >/dev/null
else
  tock start --project "$project" --description "$title" --tag "$ref" --tag aven >/dev/null
fi
