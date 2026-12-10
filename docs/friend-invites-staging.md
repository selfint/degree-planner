# Friend invites on staging

A signed-in user opens **Settings → Friends → Show invite QR**. The QR
contains a link with the user's random 10-character friend code as a URL
fragment. The same code can be entered manually. The scanner signs in,
confirms the recipient, and sends a request. The recipient accepts or
declines it in Friends. Accepting does not open or share any degree plan.

## Release order

1. In Firebase, check the published Firestore rules for the default database
   of degree-planner-d8f8d against the previous rules in Git. Staging and
   production share this database. Preserve any live policy not represented
   in Git; do not overwrite it blindly.
2. Publish the revised Firestore rules from this change. The existing
   owner-only policy for saved plans is unchanged. The only new rules cover
   the three staging-only friend collections. No index or data migration is
   needed. Keep the prior ruleset for rollback.
3. Deploy this commit with PUBLIC_DEPLOYMENT_ENV=staging. Use two accounts on
   the stable staging hostname. Start the recipient in a signed-out mobile
   browser: scan, verify the Account sign-in control is visible, sign in, verify
   the original invite opens, then send explicitly and accept on the other phone. Do not enable the
   Friends UI in a production build.

Run the regression test with the Firebase Auth and Firestore emulators:

    firebase emulators:exec --project degree-planner-d8f8d --only auth,firestore 'node scripts/testFriendPermissions.mjs'

The test only connects to loopback. It checks that neither invitation-code
listing nor cross-account plan access is allowed.
