# Miva LMS PDF Extractor — Design Spec

## Goal

Automate the extraction and download of all PDFs from a Miva University Moodle course page. The current manual process (opening each resource one by one) is too slow.

**Target URL:** `https://lms.miva.university/course/view.php?id=75`

## Phase 1: Exploration (This Spec)

A single Node.js script that authenticates to the LMS, navigates to the course page, and dumps all page data (HTML + links) for analysis. No downloads yet.

### Tech Stack

- **Runtime:** Node.js (ESM)
- **Browser automation:** Puppeteer (headed mode)
- **Config:** dotenv for credentials

### Authentication

- Credentials stored in `.env` file (`LMS_USERNAME`, `LMS_PASSWORD`)
- Moodle standard login form at `https://lms.miva.university/login/index.php`
- Target selectors: `#username`, `#password`, `#loginbtn`

### Script Behavior (`explore.mjs`)

1. Read credentials from `.env`
2. Launch visible Chrome via Puppeteer (`headless: false`)
3. Navigate to Moodle login page
4. Fill username/password, click login button
5. Wait for redirect / dashboard load
6. Navigate to `course/view.php?id=75`
7. Wait for page to fully load
8. Extract all `<a>` elements with their `href` and text content
9. Categorize links by URL pattern:
   - `mod/resource/view.php` — file resources (likely PDFs/docs)
   - `pluginfile.php` — direct file links
   - `mod/folder/view.php` — folders that may contain PDFs
   - Other links
10. Log categorized links to console
11. Save full HTML to `output/course-page.html`
12. Save structured link data to `output/links.json`
13. Keep browser open for manual inspection (close on user input or timeout)

### Project Structure

```
├── explore.mjs          # The exploration script
├── .env                 # LMS_USERNAME, LMS_PASSWORD (gitignored)
├── .env.example         # Template showing required vars
├── .gitignore           # .env, node_modules, output/
├── package.json         # puppeteer + dotenv dependencies
└── output/              # Generated at runtime (gitignored)
    ├── course-page.html # Full HTML dump
    └── links.json       # Extracted links as structured JSON
```

### Link JSON Format

```json
{
  "courseUrl": "https://lms.miva.university/course/view.php?id=75",
  "extractedAt": "2026-04-02T...",
  "links": {
    "resources": [{ "href": "...", "text": "..." }],
    "pluginFiles": [{ "href": "...", "text": "..." }],
    "folders": [{ "href": "...", "text": "..." }],
    "other": [{ "href": "...", "text": "..." }]
  }
}
```

### Out of Scope (Phase 2)

- Following resource links to resolve actual download URLs
- Downloading PDF files
- Handling pagination, nested sections, or sub-pages
- Supporting multiple courses
- Headless/CI mode

## Success Criteria

- Script opens a browser, logs in successfully, and navigates to the course page
- All links on the course page are extracted and logged to console
- HTML and JSON output files are written to `output/`
- No credentials are committed to git
