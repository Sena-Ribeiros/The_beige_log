# The Beige Log

A private mind journal for logging daily mood and understanding how it changes over time.
Life is rarely black or white, and mood is mostly somewhere in between: beige.

## How your data is stored

- Each journal is a single plain file with the `.beigelog` extension (JSON inside, readable in any text editor).
- The app opens a log file wherever it is, much like an Obsidian vault: keep yours in your Google Drive folder, and someone else can open their own file on their own computer.
- The app remembers recently opened logs so you can switch between them.
- Log files are never stored in this repository. `.gitignore` blocks `*.beigelog` files as a second safety net.

## Planned features

- Quick daily entry (mood, sleep, workload, relationships, activities, high and low points, free journal text)
- A list of life events that split charts into life stages
- Charts, statistics and automatic insights computed locally on your computer
- A beige colour theme with complementary accents

## Status

Planning. The logging schema is being finalised before the app is built.
