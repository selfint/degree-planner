# Automatic checks on nightly data PRs

GitHub requires approval for PR workflows triggered by the default workflow token.
The Data workflow can publish with a short-lived GitHub App installation token instead.
Test and GitHub Pages still run normally; publication does not merge or deploy the PR.

## One-time setup

1. In GitHub, create a private GitHub App without webhooks. Grant repository **Contents: Read and write** and **Pull requests: Read and write**, and install it on this repository only. Do not give it a branch-protection bypass.
2. Create the repository environment `planit-data-publisher`. Under deployment branches, allow only the `main` branch, without required reviewers. Do this before adding the credentials.
3. In that environment, set variable `PLANIT_DATA_APP_CLIENT_ID` to the App's Client ID and secret `PLANIT_DATA_APP_PRIVATE_KEY` to a private key generated for the App. Do not put the key in source control or chat.
4. After merging the workflow change, run **Data** from `main` or wait for the next nightly run. For a new candidate head that the App publishes, confirm both **Test** and **GitHub Pages** start without approval and pass before merging. The App doesn't change existing pending runs. If there is no new candidate, the Data workflow intentionally does not churn the branch just to restart checks.

Without the Client ID, the existing publisher still refreshes data and emits a warning about approval.
Once the Client ID is set, an invalid or missing key fails publication rather than silently falling back.
