# Miva LMS PDF Extractor (Phase 1: Exploration) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an exploration script that authenticates to Miva University's Moodle LMS, navigates to a course page, and extracts all links (categorized by type) for later PDF downloading.

**Architecture:** Single ESM script (`explore.mjs`) using Puppeteer in headed mode. Reads credentials from `.env` via dotenv. Outputs HTML dump and structured JSON link data to `output/` directory.

**Tech Stack:** Node.js (ESM), Puppeteer, dotenv

---

## File Structure

| File | Responsibility |
|------|---------------|
| `package.json` | Project metadata, dependencies (puppeteer, dotenv), run script |
| `.gitignore` | Ignore `.env`, `node_modules/`, `output/` |
| `.env.example` | Template showing required env vars |
| `.env` | Actual credentials (never committed) |
| `explore.mjs` | Main exploration script — auth, navigate, extract, save |
| `output/course-page.html` | Full HTML dump (generated at runtime) |
| `output/links.json` | Categorized links (generated at runtime) |

---

### Task 1: Project scaffolding

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "miva-pdf-extractor",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "explore": "node explore.mjs"
  },
  "dependencies": {
    "dotenv": "^16.4.7",
    "puppeteer": "^24.6.0"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules/
.env
output/
```

- [ ] **Step 3: Create `.env.example`**

```
LMS_USERNAME=your_username_here
LMS_PASSWORD=your_password_here
```

- [ ] **Step 4: Install dependencies**

Run: `npm install`
Expected: `node_modules/` created, `package-lock.json` generated

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .gitignore .env.example
git commit -m "scaffold: init project with puppeteer and dotenv"
```

---

### Task 2: Exploration script — authentication

**Files:**
- Create: `explore.mjs`

- [ ] **Step 1: Create `explore.mjs` with credential loading and login flow**

```js
import 'dotenv/config';
import puppeteer from 'puppeteer';

const LMS_BASE = 'https://lms.miva.university';
const LOGIN_URL = `${LMS_BASE}/login/index.php`;
const COURSE_URL = `${LMS_BASE}/course/view.php?id=75`;

const { LMS_USERNAME, LMS_PASSWORD } = process.env;

if (!LMS_USERNAME || !LMS_PASSWORD) {
  console.error('Missing LMS_USERNAME or LMS_PASSWORD in .env');
  process.exit(1);
}

const browser = await puppeteer.launch({ headless: false });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

// --- Login ---
console.log('Navigating to login page...');
await page.goto(LOGIN_URL, { waitUntil: 'networkidle2' });

console.log('Filling credentials...');
await page.type('#username', LMS_USERNAME);
await page.type('#password', LMS_PASSWORD);
await page.click('#loginbtn');

console.log('Waiting for login redirect...');
await page.waitForNavigation({ waitUntil: 'networkidle2' });

const currentUrl = page.url();
if (currentUrl.includes('/login/')) {
  console.error('Login failed — still on login page. Check your credentials.');
  await browser.close();
  process.exit(1);
}
console.log(`Logged in successfully. Current URL: ${currentUrl}`);
```

- [ ] **Step 2: Create `.env` with your actual credentials**

The user must manually create `.env` from `.env.example` and fill in their credentials.

- [ ] **Step 3: Run to verify login works**

Run: `npm run explore`
Expected: Browser opens, navigates to login page, fills credentials, redirects to dashboard. Console shows "Logged in successfully."

- [ ] **Step 4: Commit**

```bash
git add explore.mjs
git commit -m "feat: add Moodle authentication flow"
```

---

### Task 3: Exploration script — navigate and extract links

**Files:**
- Modify: `explore.mjs` (append after login section)

- [ ] **Step 1: Add course navigation and link extraction**

Append this code to the end of `explore.mjs`:

```js
import { mkdirSync, writeFileSync } from 'node:fs';

// --- Navigate to course page ---
console.log(`\nNavigating to course page: ${COURSE_URL}`);
await page.goto(COURSE_URL, { waitUntil: 'networkidle2' });
console.log('Course page loaded.');

// --- Extract all links ---
const allLinks = await page.evaluate(() => {
  return Array.from(document.querySelectorAll('a[href]')).map(a => ({
    href: a.href,
    text: a.textContent.trim(),
  }));
});

console.log(`\nFound ${allLinks.length} total links on the page.\n`);

// --- Categorize links ---
function categorize(links) {
  const resources = [];
  const pluginFiles = [];
  const folders = [];
  const other = [];

  for (const link of links) {
    const { href } = link;
    if (href.includes('/mod/resource/view.php')) {
      resources.push(link);
    } else if (href.includes('/pluginfile.php/')) {
      pluginFiles.push(link);
    } else if (href.includes('/mod/folder/view.php')) {
      folders.push(link);
    } else {
      other.push(link);
    }
  }

  return { resources, pluginFiles, folders, other };
}

const categorized = categorize(allLinks);

// --- Log to console ---
console.log(`=== Resources (mod/resource): ${categorized.resources.length} ===`);
for (const l of categorized.resources) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Plugin Files (pluginfile.php): ${categorized.pluginFiles.length} ===`);
for (const l of categorized.pluginFiles) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Folders (mod/folder): ${categorized.folders.length} ===`);
for (const l of categorized.folders) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Other links: ${categorized.other.length} ===`);
for (const l of categorized.other) console.log(`  ${l.text} -> ${l.href}`);

// --- Save output ---
mkdirSync('output', { recursive: true });

const html = await page.content();
writeFileSync('output/course-page.html', html, 'utf-8');
console.log('\nSaved full HTML to output/course-page.html');

const linksData = {
  courseUrl: COURSE_URL,
  extractedAt: new Date().toISOString(),
  links: categorized,
};
writeFileSync('output/links.json', JSON.stringify(linksData, null, 2), 'utf-8');
console.log('Saved link data to output/links.json');

// --- Keep browser open for inspection ---
console.log('\nBrowser left open for manual inspection. Press Ctrl+C to close.');
```

Note: The `import { mkdirSync, writeFileSync } from 'node:fs'` must be moved to the top of the file alongside the other imports.

- [ ] **Step 2: Run the full script**

Run: `npm run explore`
Expected:
1. Browser opens, logs in
2. Navigates to course page
3. Console shows categorized links with counts
4. `output/course-page.html` and `output/links.json` are created
5. Browser stays open for manual inspection

- [ ] **Step 3: Commit**

```bash
git add explore.mjs
git commit -m "feat: extract and categorize all course page links"
```

---

## Verification

After Task 3, confirm:
- [ ] `output/links.json` exists and contains categorized links
- [ ] `output/course-page.html` exists with the full page HTML
- [ ] Console output shows link categories with counts
- [ ] No `.env` file is committed (check with `git status`)
- [ ] Browser stayed open for manual inspection
