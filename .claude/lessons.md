# Lessons
- Never push to main until I say "push".
- Don't add artifacts (extra output files such as backup bundles) unless asked.
- Keep work branches local in the cloud workspace. On GitHub, push only main, after Naor says "push". Cause: every thread left a side branch on GitHub, and threads can't delete them.
- Feature versions (0.x): basic testing only, Naor checks the features. Full testing only for a major release. Cause: spent a long time on a slow Android emulator.
- Any design change: show Naor screenshots of it. Cause: Naor had to ask to see them.
- When a sign-in or system dialog fails, pass on its real error code, never a guess such as "cancelled". Cause: the Android Google sign-in hid Google's reason, so Naor's log could not explain the failure.
- Don't attach .md files to the chat. Commit them with the code. Cause: the spec was attached twice as a separate file.
- Before giving Naor a web link I cannot open, take the exact URL from the deployment. Cause: gave the Pages link in lowercase, and Pages paths are case-sensitive.
- A vague layout ask ("fill the gap"): show one mockup of the reading before building it. Cause: filled a wide Settings with extra columns; Naor wanted it centred and bigger.
