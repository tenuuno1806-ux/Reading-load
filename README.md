# Reading Load

A Chrome extension that adds up the readings on a course page and tells you how long they will take.

<!-- Add a screenshot: save it as screenshot.png in this folder, then remove these comment marks.
![Reading Load showing a total time and daily plan](screenshot.png)
-->

## Why

Course pages list readings as links, so it's hard to tell whether a week means 40 minutes or 4 hours. Reading Load opens each one, counts the words and splits the total across the days you have left.

## Features

- Reads PDFs, web pages, Google Docs, and links to Google Slides and Drive PDFs
- Finds the links inside a Google Doc
- Splits the total into minutes per day before a finish date
- Uses your own reading speed, with a built-in speed test
- Lets you mark each reading as Skim, Read or Study
- Lets you type a page count for anything it can't open

## Install

1. Download this repository (**Code > Download ZIP**) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.

## Use

1. Open a course page or Google Doc. On a normal web page, you can highlight a section to include only its links.
2. Click the Reading Load icon.
3. Tick your readings and click **Estimate time**.

## How it works

| File | Role |
|---|---|
| `background.js` | Collects links from the current page when the icon is clicked |
| `reader.js` | Downloads each reading and counts its words |
| `planner.html`, `planner.css`, `planner.js` | Show the list, total and daily plan |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/), used to extract text from PDFs |

    minutes = words / reading speed × depth

Depth is 0.5 for Skim, 1 for Read and 1.75 for Study. These are rough starting values, not research-based figures.

## Privacy

There is no server, account or tracking. Readings are downloaded from their original sites and processed in the browser. The extension asks for access only to the sites your chosen readings are on, plus Google's file download addresses for Google files.

## Limitations

- Scanned PDFs are estimated at 400 words per page
- Word and PowerPoint files need a page count
- Plans are not saved after the browser closes

## Credits

PDF text extraction uses PDF.js by Mozilla, under the Apache License 2.0. The first version was built with help from Claude, an AI assistant.
