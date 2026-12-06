# The Beige Log

A private mind journal for logging daily mood and understanding how it changes over time.
Life is rarely black or white, and mood is mostly somewhere in between: beige.

## Install on Windows

1. Open the **Actions** tab of this repository and click the latest green **Build Windows installer** run.
2. Under **Artifacts**, download **The-Beige-Log-Windows-installer** and unzip it.
3. Run the `The Beige Log_..._x64-setup.exe` file inside. Windows may warn that the app is from an unknown publisher, because it is not code signed: click **More info**, then **Run anyway**.

Every push to `main` builds a fresh installer automatically.

## How your data is stored

- Each journal is a single file with the `.beigelog` extension (plain JSON, readable in any text editor). It grows by roughly 1 KB per day.
- The app opens a log wherever it is, much like an Obsidian vault: keep yours in your Google Drive folder, and someone else can open their own file on their own computer.
- The app reopens the last log on start and remembers recent logs.
- Every save keeps the previous version next to the log as `.beigelog.bak`.
- Log files never belong in this repository. `.gitignore` blocks `*.beigelog` files as a second safety net.
- Nothing is sent anywhere. All statistics and insights are computed on your computer.

## What it does

- **Today**: a two minute daily entry. Mood (1 to 10), mood compared with your usual (-2 to +2), energy, stress, sleep hours and quality, workload, relationships with your girlfriend and friends, whether you saw friends, activities, high and low points, other tags, a time use summary, and a free journal.
- **Journal**: every day you logged, searchable and filterable by life stage.
- **Insights**: mood over time with a 7 day average, life stages and periods; automatic findings in plain language (which factors go with better or worse days, next day effects, sleep thresholds, activities and tags, weekdays, how much mood carries over, and changes between life stages); charts for each.
- **Life events**: big changes that split your timeline into life stages. Events with an end date (a trip, an illness) are shown as periods. The app also suggests events from sentences in your journal that sound like big changes.
- **Monthly check-in**: life satisfaction (SWLS), low mood (PHQ-9) and anxiety (GAD-7), with history.

## Developing

Needs Node.js 22 and Rust.

```
npm install
npm run tauri dev     # run the desktop app with live reload
npm run dev           # or just the interface in a browser; add ?demo to the address for made-up data
npm run tauri build   # build an installer for this computer
```

The interface is TypeScript with no framework (`src/`). The small Rust back end in `src-tauri/` only reads and writes `.beigelog` files.
