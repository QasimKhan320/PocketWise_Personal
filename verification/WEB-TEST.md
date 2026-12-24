# PocketWise Personal · Desktop web test

Use a private browser window on the study PC. Keep the answer key and notes away from participants. Allow 15–20 minutes per person. Start with Qasim as a rehearsal, then invite six people who regularly manage an allowance or salary. Keep the rehearsal out of the participant results.

## Start a session

From the PocketWise Personal project root in PowerShell, run `.\verification\Web-Rehearsal.ps1`. This workstation needs the existing portable Java and PostgreSQL tools, Node, the built jar and the production frontend build. Wait for the ready message and open http://127.0.0.2:3310 in the private window. The launcher serves the built web page and a separate Spring instance with a temporary database. It leaves the regular preview alone.

Make a private copy of [web-scorecard.csv](web-scorecard.csv) outside the repository. Use one row per person. Save no names, passwords, recovery codes or exact personal financial information. Ask permission to time tasks and take anonymous notes. Skip the session if the person declines. Do not record the screen.

## Read aloud

“We’re testing PocketWise. You can stop at any time. Please use only the fictional details I give you. Tell me what you expect to happen if something feels confusing. May I time the tasks and take anonymous notes?”

1. “Create a test profile and sign in. Use a made-up username and a new throwaway password of at least 15 characters. Keep the recovery code private.”
2. “You have PKR 8,000 in Bank A and PKR 2,000 in Wallet B today. Set them up. Set aside PKR 3,000 for Food. What changed?”
3. “Record these four purchases one by one. All were paid today from Wallet B using Food.” Read each purchase separately and name the route from the scorecard. Use A for **+ Transaction** and B for **Quick expense**. Leave category at the default. The purchases are Tea 200, Lunch 300, Juice 200 and Dinner 300.
4. “You checked the receipt. Dinner actually cost PKR 250. Fix it and show me what changed.”
5. “Move PKR 500 from Bank A to Wallet B. It arrived today. How much is left for Food? How much do you own in total? Did this transfer count as spending?”
6. “Which entry method would you use again? What would make you stop using PocketWise? What would you change first?”

## Moderator notes

Time sign-in separately. Start each purchase timer when the participant understands the task and stop when the correct save appears. If blocked, ask what they expected before offering help. Mark assisted tasks and failed saves separately. Leave unsuccessful times blank. Record whether the person understood the distinction between the source account and Food without hints. Never score an assisted explanation as independent.

After four purchases expect Food 2,000 and Wallet B 1,000. Correcting Dinner restores 50 to both. After the transfer expect Bank A 7,500, Wallet B 1,550, total owned 9,050, Food 2,050, unassigned 7,000 and net spending 950. If an earlier task failed, record it and restore the intended state before continuing.

Ask the participant to sign out. Close all private windows and press Enter in the launcher to stop and discard the rehearsal database. Restart for each participant. An interrupted terminal may require cleanup before restarting.

Compare each person's first and repeat time per route, unaided completions, wrong balances, duplicate saves and explanations. Investigate any incorrect balance or unexpected data exposure before more sessions. Fix recurring points of confusion and retest with fresh people. This exercise measures desktop usability. It cannot establish long-term retention, native app demand or readiness for real financial records.

