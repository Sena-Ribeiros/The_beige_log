# The Beige Log

A private mind journal for logging daily mood and understanding how it changes over time.
Life is rarely black or white, and mood is mostly somewhere in between: beige.

## Install on Windows

1. Open the **Actions** tab of this repository and click the latest green **Build Windows installer** run.
2. Under **Artifacts**, download **The-Beige-Log-Windows-installer** and unzip it.
3. Run the `The Beige Log_..._x64-setup.exe` file inside. Windows may warn that the app is from an unknown publisher, because it is not code signed: click **More info**, then **Run anyway**.

Every push to `main` builds a fresh installer automatically.

## Install on Android

1. Open the **Actions** tab of this repository and click the latest green **Build Android app** run.
2. Under **Artifacts**, download **The-Beige-Log-Android-app** on the phone (or on the computer and copy it over) and unzip it.
3. Tap `The-Beige-Log.apk`. Android asks to allow installing apps from this source (your browser or file manager): allow it, then tap **Install**. Play Protect may warn that the app is unknown, because it is not from the Play Store: choose **Install anyway**.
4. In the app, tap **Open a log**. The phone's file picker opens: tap the menu, choose **Drive**, and pick the same `.beigelog` file the computer uses. The app remembers it and reopens it next time.

Every push to `main` builds a fresh Android app too. New builds install over the old one when the repository has the signing key secrets (`ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`); without them each build is signed with a new key, so uninstall the old app first (the log itself is safe in Drive).

## Using the computer and the phone together

Both apps open the same `.beigelog` file in Google Drive. Before every save, the app reads the file again and merges: what you changed on this device wins for those answers, and everything the other device saved is kept, even on the same day (for example the morning written on the phone and the time use added on the computer). When you come back to the app, it reads the file again and shows what the other device saved. Drive needs a moment to sync, so give it a few seconds after saving on one device before opening the other.

The phone app does not read the time use folder (Google Drive doesn't let phone apps open folders). The computer app reads it, and the days it fills in reach the phone through the shared log. On the phone you can still paste the time_audit answer on the Today page. Reports are saved as a Word file or a web page; for a PDF, open the web page in Chrome and use Share, Print, Save as PDF.

## How your data is stored

- Each journal is a single file with the `.beigelog` extension (plain JSON, readable in any text editor). It grows by roughly 1 KB per day.
- The app opens a log wherever it is, much like an Obsidian vault: keep yours in your Google Drive folder, and someone else can open their own file on their own computer.
- The app reopens the last log on start and remembers recent logs.
- Every save keeps the previous version next to the log as `.beigelog.bak` (on the phone, inside the app's own storage).
- Log files never belong in this repository. `.gitignore` blocks `*.beigelog` files as a second safety net.
- Nothing is sent anywhere. All statistics and insights are computed on your computer.

## What it does

- **Today** has two parts. In the **morning**: how you woke up feeling, how well you slept, how rested you felt (the Consensus Sleep Diary question, Carney et al. 2012), how you woke up (on your own on time, too early or overslept, or with the alarm and how much you snoozed) and how hard it was to get up. Hours slept are not typed anywhere: the analyses read them from the Sleep share of the time audit line, whose day starts at the Sleep event. The first save of the day opens a **thought for the day** in a pop-up window: a short research finding with its reference, picked at random without repeats and saved with that day. A 💡 button next to Save, and on each day in the Journal, opens it again. The Journal shows each day's own journal text, not the thought. In the **evening**: overall mood, energy, stress, how present you were, how rushed you felt, workload, how things felt with your girlfriend, friends and family and how much time you spent with them (asked after the time use, so you can read the hours from it), activities, high and low points, tags, a free journal, and the day's **time use** from the time_audit skill in Claude. The time use box shows a grey prompt to run the skill; paste its answer there, or press Update to read it from the Drive folder.
- **A day lasts until the next morning part.** An evening written after midnight still belongs to that day and isn't marked late, unless the next morning was already written. Between midnight and 6 AM the Today page opens on the day before if its evening is still missing.
- Ratings use **words and example sentences** instead of numbers, so you match a description rather than shift a scale. Numbers are only stored behind the scenes.
- The Time use card keeps the day's **hours in seven areas** (Sleep, Exercise, Hobbies, Logistics, Work, Other projects, Other), chosen by hand or filled in from an imported or pasted line, whose own areas are sorted into these by name. Every analysis uses these hours, and a bar chart at the end of the card shows how the day was spent (including any hours not filled in), followed by the screen time from the line: phone and laptop totals, one stacked bar split by each kind of use the line names (each kind in its own app's colour, such as YouTube red and Instagram pink), and the rest as "Other". Time with your partner, friends and family is read from the line when there is one.
- **Optional link to the time use audit skill through Google Drive**: the skill saves one file per day (`YYYY-MM-DD.md`, first line is the time use line, then the day's analysis) in a Drive folder. A day's file can end with a `Corrected days` list of full lines (for example the day before, rechecked once finished), so importing one day's file also corrects the day before. On the phone, after you import a day's file the app asks whether to update the day before too and lets you pick that day's file. On the computer the folder holds every file, so one import refreshes both days. On some days it also writes a review (`review START to END.md`: work week or full week) that rechecks the calendar and corrects earlier days. Choose that folder in Settings and press **Import time audit** on the Today page (on the phone, the same button lets you pick the day's file) after running the skill (the app reads the folder only then). The app then fills in every day and shows each day's analysis on that day's page. Reviews go to the **Weeks** page instead. Every analysis and review is copied into your `.beigelog` file, so deleting old files from Drive loses nothing. Without the folder, the app works the same: paste the skill's answer, or skip time use.
- The app records **when each part was written**. Parts written two or more days later are marked, and the Insights page can leave them out.
- **Journal**: every day with its journal text, searchable. A 💡 button opens that day's thought.
- **Calendar**: a year of days, each coloured by mood, with life events marked. Click a day to open it.
- **Weeks**: work week (Monday to Friday) and full week (Monday to Sunday). Each period shows the mental log for those days (mood compared with your usual, energy, stress, sleep quality, high and low points, tags) on the left, and on the right the time side (sleep hours, time with people, exercise, time use) with the time_audit review of the same days when there is one.
- **Insights**: mood over time with gaps where days were not logged; findings the app works out itself, in two columns (better days and harder days), each opening its numbers in a pop-up (at least 30 for correlations and 10 with and without for tags, with weekdays and weekends compared separately); same day and next day effects of every factor; morning to evening changes; a mood and energy chart with four quadrants; mood dynamics (variability, day to day jumps and inertia) per month and per life stage, with a gently worded flag when inertia and variability rise together for weeks; tags, life stages and weekdays.
- **Life events**: big changes that split the timeline into life stages, rated by how big they felt and whether they felt good or hard, with a recovery curve for the weeks after each event.
- **Report for a psychologist**: with the Export report button at the top right, export the last week, month, 3 months or 12 months as a PDF (print), a Word file or a web page: averages and changes, mood chart and dynamics, questionnaire scores item by item, life events, time use and a day by day table. Journal text is left out unless you tick it.
- **Screen time**: when the time use line ends with a screen section (phone, laptop, YouTube, Instagram, other social, unlocks), the app shows it with the day, adds weekly averages on the Weeks page, includes it in reports, and analyses phone time, laptop time, video and social apps and unlocks like any other factor. Days logged "so far" are left out of the analysis until a review corrects them.
- **Habits**: habits you choose in Settings, each with a positive, neutral or negative connotation, ticked in the What happened card, ticked each day on the Today page. Insights shows how often you did each one, a strip of the last 8 weeks, streaks, and mood on days with and without it. Habits stay out of exported reports unless you tick the private details box.
- **Reminders**: in Settings, choose an hour for a morning and an evening notification (per device). The phone shows them every day even when the app is closed; the computer shows them while the app is open, only if that part isn't written yet.
- **People**: a new log asks whether you have a partner (and what to call them) and whether to ask about friends and family. Change it any time in Settings.
- **Monthly check-in**: life satisfaction (SWLS), low mood (PHQ-9) and anxiety (GAD-7), in their published wording (including the PHQ-9 and GAD-7 difficulty question), with charts over time. If PHQ-9 question 9 is answered above "not at all", crisis lines appear at once.

## Developing

Needs Node.js 22 and Rust.

```
npm install
npm run tauri dev     # run the desktop app with live reload
npm run dev           # or just the interface in a browser; add ?demo to the address for made-up data
npm run tauri build   # build an installer for this computer
npx tauri android init && npx tauri android dev   # run on a phone or emulator (needs Android Studio, the SDK and NDK)
```

The interface is TypeScript with no framework (`src/`). The small Rust back end in `src-tauri/` only reads and writes `.beigelog` files. On Android it uses the system file picker through `tauri-plugin-android-fs` (`src-tauri/src/android.rs`), and the phone layout is the same interface with a bottom bar below 700 pixels wide. `src/merge.ts` merges the two devices' changes.
