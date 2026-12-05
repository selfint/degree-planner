#!/usr/bin/env bash
set -euo pipefail

base_ref=refs/heads/main
candidate_ref=refs/heads/generate-data
paths=(static/courseData.json static/catalogs.json static/_catalogs)

remote_tip() {
    git ls-remote --refs origin "$1" | cut -f1
}

open_candidate_pr() {
    gh pr list --state open --base main --head generate-data \
        --json isCrossRepository,url --jq '.[] | select(.isCrossRepository | not) | .url'
}

base=$(git rev-parse HEAD)
if [[ $(remote_tip "$base_ref") != "$base" ]]; then
    echo "main changed during the refresh; leaving the pending candidate untouched." >&2
    exit 1
fi

# Include added and removed generated files, not just unstaged tracked changes.
git add -A -- "${paths[@]}"
while IFS= read -r -d '' path; do
    case "$path" in
        static/courseData.json|static/catalogs.json|static/_catalogs/*.json) ;;
        *) echo "Refusing to publish a non-generated path: $path" >&2; exit 1 ;;
    esac
done < <(git diff --cached --no-renames --name-only -z)
tree=$(git write-tree)
pending=$(remote_tip "$candidate_ref")
if [[ -n $pending ]]; then
    git fetch --no-tags --depth=1 origin "$pending"
fi
pr=$(open_candidate_pr)

if [[ $tree == "$(git rev-parse "$base^{tree}")" ]]; then
    if [[ -n $pr && -n $pending ]] && ! git diff --quiet "$pending" "$base" -- "${paths[@]}"; then
        echo "::warning::The new snapshot matches main; the previously pending data candidate is superseded. Review $pr before any merge."
    else
        echo "The validated snapshot matches main; nothing to publish."
    fi
    exit 0
fi

keep_pending=false
if [[ -n $pending ]]; then
    # Read the raw parent: the pending commit was fetched with depth=1.
    parent=$(git cat-file commit "$pending" | sed '/^$/,$d; /^parent /!d; s/^parent //')
    if [[ $parent == "$base" && $tree == "$(git rev-parse "$pending^{tree}")" ]]; then
        keep_pending=true
        echo "The existing candidate already has this snapshot and base: $pending"
    fi
fi

if [[ $(remote_tip "$base_ref") != "$base" ]]; then
    echo "main changed before publication; leaving the pending candidate untouched." >&2
    exit 1
fi
if [[ $keep_pending == false ]]; then
    git -c user.name='github-actions[bot]' -c user.email='github-actions[bot]@users.noreply.github.com' \
        commit -m '[Automated] Update data'
    git push "--force-with-lease=$candidate_ref:$pending" origin "HEAD:$candidate_ref"
elif [[ $(remote_tip "$candidate_ref") != "$pending" ]]; then
    echo "The candidate changed before publication; leaving it untouched." >&2
    exit 1
fi

if [[ -n $pr ]]; then
    echo "Use existing data pull request: $pr"
else
    # A maintainer could open the PR between lookup and creation.
    if ! gh pr create --base main --head generate-data \
        --title "[Automated] Update course data $(date +'%d-%m-%Y')" \
        --body 'This automated PR updates the generated Technion SAP course and catalog data.'; then
        pr=$(open_candidate_pr)
        if [[ -z $pr ]]; then
            echo "Could not create or find the open data pull request." >&2
            exit 1
        fi
        echo "Use existing data pull request: $pr"
    fi
fi

# Only start new validation after an actual publication. An unchanged or
# superseded candidate must not fire another full browser test suite.
if [[ $keep_pending == false && -n ${GITHUB_OUTPUT:-} ]]; then
    printf 'candidate_sha=%s\n' "$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"
fi
